import type { AnimationOptions } from "./types.js";
import { stepSpring as stepSpringRaw } from "./spring.js";
import { getEasing } from "./easing.js";
import { interpolate, isColorProperty } from "./interpolate.js";
import { isSpringConfig, springProgress } from "./spring.js";
import type { SpringConfig } from "./types.js";
import type { MotionEngine } from "./engine.js";

export type AnimateInput = Record<string, unknown>;
export interface AnimateTarget {
  [key: string]: unknown;
}

function validateTiming(options: ImplicitAnimationOptions) {
  if (
    !Number.isFinite(options.duration ?? 0) ||
    !Number.isFinite(options.delay ?? 0)
  )
    throw new RangeError("Animation duration and delay must be finite");
}

// Ignore sub-nanosecond drift at fractional frame boundaries.
function timeDifference(a: number, b: number): number {
  const difference = a - b;
  return Math.abs(difference) < 1e-7 ? 0 : difference;
}

export class Animation {
  private finishedResolvers = Promise.withResolvers<void>();
  get finished(): Promise<void> {
    return this.finishedResolvers.promise;
  }
  private readonly target: AnimateTarget;
  private readonly from: AnimateInput = {};
  private readonly to: AnimateInput = {};
  private readonly keys: string[];
  private readonly options: AnimationOptions;
  private reduced: boolean;
  private revision = 0;
  private readonly engine: MotionEngine;
  elapsed = 0;
  iteration = 0;
  direction: 1 | -1 = 1;
  paused = false;
  done = false;
  started = false;
  cancelled = false;
  private rawProgress = 0;
  private delayLeft = 0;

  constructor(
    engine: MotionEngine,
    target: AnimateTarget,
    props: AnimateInput,
    options: AnimationOptions = {},
    reduced = false,
  ) {
    validateTiming(options);
    this.engine = engine;
    this.target = target;
    this.options = {
      duration: options.spring && options.duration === undefined ? 600 : 300,
      easing: "easeOutCubic",
      ...options,
    };
    this.reduced = reduced || options.reducedMotion === true;
    this.direction = options.direction === "reverse" ? -1 : 1;
    this.rawProgress = this.direction === 1 ? 0 : 1;
    this.elapsed = this.rawProgress * this.duration;
    this.delayLeft = Math.max(0, options.delay ?? 0);
    this.keys = Object.keys(props);
    for (const key of this.keys) {
      const value = this.target[key];
      this.from[key] =
        value === undefined
          ? typeof props[key] === "number"
            ? 0
            : props[key]
          : value;
      this.to[key] = props[key];
    }
    if (this.reduced) this.finish();
  }

  get progress(): number {
    return this.direction === 1 ? this.rawProgress : 1 - this.rawProgress;
  }

  get duration(): number {
    return Math.max(0, this.options.duration ?? 300);
  }

  play(): this {
    if (this.done) return this;
    this.paused = false;
    if (this.reduced) return this.finish();
    this.engine.add(this);
    return this;
  }

  pause(): this {
    if (this.done) return this;
    this.revision++;
    this.paused = true;
    this.engine.remove(this);
    return this;
  }

  resume(): this {
    return this.play();
  }

  private ensurePromise(): void {
    // A resolved finished promise from a previous run must not satisfy
    // awaiters of a restarted animation.
    this.finishedResolvers = Promise.withResolvers<void>();
  }

  reverse(): this {
    this.revision++;
    this.direction = (this.direction * -1) as 1 | -1;
    if (this.done) {
      this.done = false;
      this.cancelled = false;
      this.iteration = 0;
      this.ensurePromise();
      // Restart from the opposite endpoint.
      this.rawProgress = this.direction === 1 ? 0 : 1;
      this.elapsed = this.rawProgress * this.duration;
    }
    this.started = true;
    this.delayLeft = 0;
    return this.play();
  }

  finish(): this {
    if (this.done) return this;
    this.delayLeft = 0;
    this.started = true;
    const final = this.direction === 1 ? 1 : 0;
    this.rawProgress = final;
    this.elapsed = this.rawProgress * this.duration;
    this.complete(true);
    return this;
  }

  cancel(): this {
    if (this.done) return this;
    this.cancelled = true;
    this.done = true;
    this.engine.remove(this);
    this.finishedResolvers.resolve();
    return this;
  }

  retarget(props: AnimateInput, options?: AnimationOptions): this {
    if (options) validateTiming(options);
    this.revision++;
    if (this.done) this.ensurePromise();
    if (options) Object.assign(this.options, options);
    this.reduced = options?.reducedMotion ?? this.reduced;
    for (const [key, value] of Object.entries(props)) {
      if (!this.keys.includes(key)) this.keys.push(key);
      this.to[key] = value;
    }
    for (const key of this.keys) this.from[key] = this.target[key];
    this.direction = 1;
    this.rawProgress = 0;
    this.elapsed = 0;
    this.iteration = 0;
    this.delayLeft = Math.max(0, this.options.delay ?? 0);
    this.done = false;
    this.cancelled = false;
    this.started = false;
    return this.play();
  }

  private applyExact(t: number) {
    const endpoint = t === 1 ? this.to : this.from;
    for (const key of this.keys) this.target[key] = endpoint[key];
  }

  private applyAt(raw: number) {
    const t = isSpringConfig(this.options.spring)
      ? springProgress(raw * this.duration, this.options.spring)
      : getEasing(this.options.easing)(raw);
    const values: Record<string, unknown> = {};
    for (const key of this.keys)
      values[key] = interpolate(this.from[key], this.to[key], t);
    for (const key of this.keys) this.target[key] = values[key];
    this.options.onUpdate?.(t);
  }

  private complete(applyFinal = false) {
    if (this.done) return;
    const finished = this.finishedResolvers;
    this.done = true;
    this.cancelled = false;
    this.engine.remove(this);
    const fill = this.options.fill ?? "forwards";
    try {
      if (
        applyFinal &&
        (this.reduced || fill === "forwards" || fill === "both")
      ) {
        const final = this.direction === 1 ? 1 : 0;
        this.applyExact(final);
        this.options.onUpdate?.(final);
      }
      this.options.onComplete?.();
    } finally {
      finished.resolve();
    }
  }

  private advanceLoop(): boolean {
    const loop = this.options.loop;
    const maxLoops =
      loop === true
        ? Infinity
        : typeof loop === "number"
          ? Math.max(0, loop)
          : 0;
    if (this.iteration >= maxLoops) return false;
    this.iteration++;
    if (this.options.alternate) {
      this.direction = (this.direction * -1) as 1 | -1;
    } else {
      this.rawProgress = this.direction === 1 ? 0 : 1;
      this.elapsed = this.rawProgress * this.duration;
    }
    this.options.onLoop?.(this.iteration);
    return true;
  }

  /** @internal */
  tick(deltaMs: number): boolean {
    if (this.done) return false;
    if (this.paused) return true;
    const revision = this.revision;
    if (!this.started) {
      if (this.delayLeft > 0) {
        const fill = this.options.fill ?? "forwards";
        if (fill === "backwards" || fill === "both")
          this.applyAt(this.rawProgress);
        if (this.done || revision !== this.revision) return !this.done;
        const remainder = timeDifference(deltaMs, this.delayLeft);
        this.delayLeft = Math.max(0, -remainder);
        if (this.delayLeft > 0) return true;
        deltaMs = remainder;
      }
      this.started = true;
      this.options.onStart?.();
      if (this.done || revision !== this.revision) return !this.done;
      if (deltaMs === 0 && this.duration > 0) return true;
    }
    const duration = this.duration;
    while (true) {
      const remaining =
        this.direction === 1 ? duration - this.elapsed : this.elapsed;
      const remainder = timeDifference(deltaMs, remaining);
      if (remainder < 0) {
        this.elapsed += deltaMs * this.direction;
        this.rawProgress = this.elapsed / duration;
        this.applyAt(this.rawProgress);
        return !this.done;
      }
      this.rawProgress = this.direction === 1 ? 1 : 0;
      this.elapsed = this.rawProgress * duration;
      this.applyExact(this.rawProgress);
      this.options.onUpdate?.(this.rawProgress);
      if (this.done || revision !== this.revision) return !this.done;
      if (!this.advanceLoop()) {
        this.complete();
        return false;
      }
      if (this.done || revision !== this.revision) return !this.done;
      if (duration === 0 || remainder === 0) return true;
      if (remaining > 0 && remainder === deltaMs)
        throw new RangeError("Animation duration is too small to advance time");
      deltaMs = remainder;
    }
  }
}

export interface ImplicitAnimationOptions {
  spring?: SpringConfig;
  duration?: number;
  delay?: number;
  easing?: AnimationOptions["easing"];
}

/** Animates a single host property and retargets seamlessly when reactive input changes. */
export class PropertyAnimation {
  private finishedResolvers = Promise.withResolvers<void>();
  get finished(): Promise<void> {
    return this.finishedResolvers.promise;
  }
  private from: unknown;
  private to: unknown;
  private current: unknown;
  private elapsed = 0;
  private started = false;
  private delayLeft: number;
  paused = false;
  done = false;
  private springState?: { value: number; velocity: number };
  private readonly engine: MotionEngine;
  private readonly set: (value: unknown) => void;
  private readonly options: ImplicitAnimationOptions;
  private readonly reduced: boolean;
  private readonly delay: number;
  private readonly duration: number;

  constructor(
    engine: MotionEngine,
    from: unknown,
    to: unknown,
    set: (value: unknown) => void,
    options: ImplicitAnimationOptions = {},
    reduced = false,
  ) {
    validateTiming(options);
    this.engine = engine;
    this.from = from;
    this.current = from;
    this.to = to;
    this.set = set;
    this.options = options;
    this.reduced = reduced;
    this.delay = options.delay ?? 0;
    this.delayLeft = this.delay;
    this.duration = Math.max(0, options.duration ?? 300);
    this.prepare();
  }

  private prepare(): void {
    const { from, to, options } = this;
    this.springState = undefined;
    if (
      typeof from === "number" &&
      typeof to === "number" &&
      isSpringConfig(options.spring)
    ) {
      this.springState = {
        value: from,
        velocity: options.spring.initialVelocity ?? 0,
      };
    }
    const incompatible =
      !(typeof from === "number" && typeof to === "number") &&
      !(
        typeof from === "string" &&
        typeof to === "string" &&
        isColorProperty("color", from) &&
        isColorProperty("color", to)
      );
    if (this.reduced || incompatible || from === to) this.finish();
  }

  retarget(to: unknown): void {
    if (!this.done && this.springState && typeof to === "number") {
      this.to = to;
      this.play();
      return;
    }
    if (this.done) this.finishedResolvers = Promise.withResolvers<void>();
    this.from = this.current;
    this.to = to;
    this.elapsed = 0;
    this.delayLeft = this.done ? this.delay : 0;
    this.started = !this.done;
    this.done = false;
    this.paused = false;
    this.prepare();
    this.play();
  }

  play(): this {
    if (this.done) return this;
    this.paused = false;
    this.engine.add(this);
    return this;
  }
  pause(): this {
    this.paused = true;
    this.engine.remove(this);
    return this;
  }
  cancel(): this {
    if (this.done) return this;
    this.done = true;
    this.engine.remove(this);
    this.finishedResolvers.resolve();
    return this;
  }
  finish(): this {
    if (this.done) return this;
    const finished = this.finishedResolvers;
    this.done = true;
    this.engine.remove(this);
    this.current = this.to;
    try {
      this.set(this.current);
    } finally {
      finished.resolve();
    }
    return this;
  }

  tick(deltaMs: number): boolean {
    if (this.done) return false;
    if (this.paused) return true;
    if (!this.started) {
      if (this.delayLeft > 0) {
        const remainder = timeDifference(deltaMs, this.delayLeft);
        this.delayLeft = Math.max(0, -remainder);
        if (this.delayLeft > 0) return true;
        deltaMs = remainder;
      }
      this.started = true;
      if (deltaMs === 0 && (this.duration > 0 || this.springState)) return true;
    }
    if (this.springState && typeof this.to === "number") {
      this.springState = step(
        this.springState,
        this.to,
        deltaMs,
        this.options.spring!,
      );
      if (
        this.springState.value === this.to &&
        this.springState.velocity === 0
      ) {
        this.finish();
        return false;
      }
      this.current = this.springState.value;
    } else {
      this.elapsed += deltaMs;
      if (timeDifference(this.elapsed, this.duration) >= 0) {
        this.finish();
        return false;
      }
      const t = this.elapsed / this.duration;
      this.current = interpolate(
        this.from,
        this.to,
        getEasing(this.options.easing)(t),
      );
    }
    this.set(this.current);
    return !this.done;
  }
}

function step(
  state: { value: number; velocity: number },
  target: number,
  dt: number,
  config: SpringConfig,
) {
  return stepSpringRaw(state, target, dt, config);
}
