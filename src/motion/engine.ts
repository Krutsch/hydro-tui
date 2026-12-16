import {
  Animation,
  PropertyAnimation,
  type AnimateInput,
  type AnimateTarget,
  type ImplicitAnimationOptions,
} from "./animation.js";
import type { AnimationOptions } from "./types.js";

export interface FrameSource {
  start(callback: (deltaMs: number) => void): void;
  stop(): void;
}

interface Active {
  tick(deltaMs: number): boolean;
  cancel?(): void;
  finish?(): void;
}

export interface TimerProvider {
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface MotionOptions {
  fps?: number;
  reducedMotion?: boolean;
  duration?: number;
  onFrame?: (deltaMs: number) => void;
}

/**
 * Owns every active tween/spring for an application. The frame source is
 * attached only while something is animating, so an idle UI schedules no work.
 */
export class MotionEngine {
  fps: number;
  reducedMotion: boolean;
  defaultDuration: number;
  private readonly active = new Map<Active, symbol>();
  private source?: FrameSource;
  private frame?: (deltaMs: number) => void;
  private readonly deferred = new Set<() => void>();
  private timerApi: TimerProvider = {
    setTimeout: (callback, delayMs) => setTimeout(callback, delayMs),
    clearTimeout: (handle) =>
      clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  private readonly onFrame?: (deltaMs: number) => void;

  constructor(options: MotionOptions = {}) {
    this.fps = Math.min(120, Math.max(1, options.fps ?? 30));
    this.reducedMotion = options.reducedMotion ?? false;
    this.defaultDuration = options.duration ?? 300;
    this.onFrame = options.onFrame;
  }

  get activeCount(): number {
    return this.active.size;
  }
  get isRunning(): boolean {
    return this.frame !== undefined && this.active.size > 0;
  }

  setFrameSource(source: FrameSource | undefined): void {
    this.stop();
    this.source = source;
    if (this.active.size > 0) this.start();
  }

  add(animation: Active): void {
    if (this.active.has(animation)) return;
    const registration = Symbol();
    this.active.set(animation, registration);
    try {
      this.start();
    } catch (error) {
      if (this.active.get(animation) === registration)
        this.active.delete(animation);
      throw error;
    }
  }

  remove(animation: Active): void {
    this.active.delete(animation);
    if (this.active.size === 0) this.stop();
  }

  animate(
    target: AnimateTarget,
    props: AnimateInput,
    options: AnimationOptions = {},
  ): Animation {
    const animation = new Animation(
      this,
      target,
      props,
      { ...options, duration: options.duration ?? this.defaultDuration },
      options.reducedMotion ?? this.reducedMotion,
    );
    if (!animation.done) animation.play();
    return animation;
  }

  animateProperty(
    from: unknown,
    to: unknown,
    set: (value: unknown) => void,
    options: ImplicitAnimationOptions = {},
  ): PropertyAnimation {
    const animation = new PropertyAnimation(
      this,
      from,
      to,
      set,
      { ...options, duration: options.duration ?? this.defaultDuration },
      this.reducedMotion,
    );
    if (!animation.done) this.add(animation);
    return animation;
  }

  /** Supply custom timers (used by deterministic tests with a ManualClock). */
  setTimers(api: TimerProvider): void {
    this.timerApi = api;
  }

  defer(callback: () => void, delayMs: number, onCancel?: () => void): void {
    const provider = this.timerApi;
    let timer: unknown;
    const cancel = () => {
      if (!this.deferred.delete(cancel)) return;
      provider.clearTimeout(timer);
      onCancel?.();
    };
    this.deferred.add(cancel);
    try {
      timer = provider.setTimeout(
        () => {
          if (this.deferred.delete(cancel)) callback();
        },
        Math.max(0, delayMs),
      );
    } catch (error) {
      this.deferred.delete(cancel);
      throw error;
    }
    (timer as { unref?: () => void } | undefined)?.unref?.();
  }

  /** Like animation.finished, a wait also settles when the engine is cleared. */
  wait(delayMs: number): Promise<void> {
    const resolvers = Promise.withResolvers<void>();
    this.defer(resolvers.resolve, delayMs, resolvers.resolve);
    return resolvers.promise;
  }

  tick(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs < 0)
      throw new RangeError("Animation delta must be finite and non-negative");
    // A callback can remove and re-register the same handle within a frame.
    const frame = [...this.active];
    this.onFrame?.(deltaMs);
    for (const [animation, registration] of frame) {
      if (this.active.get(animation) !== registration) continue;
      if (
        !animation.tick(deltaMs) &&
        this.active.get(animation) === registration
      )
        this.remove(animation);
    }
  }

  advance(ms: number, stepMs = 1000 / this.fps): void {
    if (!Number.isFinite(ms) || !Number.isFinite(stepMs) || stepMs <= 0)
      throw new RangeError(
        "Animation advance requires finite time and a positive step",
      );
    if (ms <= 0) {
      this.tick(0);
      return;
    }
    if (ms - stepMs === ms || ms / stepMs > Number.MAX_SAFE_INTEGER)
      throw new RangeError("Animation step is too small to advance time");
    // Absolute frame boundaries avoid accumulating fractional frame error.
    let elapsed = 0;
    for (let frame = 1; elapsed < ms; frame++) {
      const boundary = frame * stepMs;
      const next = ms - boundary <= Number.EPSILON * ms ? ms : boundary;
      this.tick(next - elapsed);
      elapsed = next;
    }
  }

  clear(): void {
    for (const [animation, registration] of [...this.active]) {
      if (this.active.get(animation) !== registration) continue;
      this.remove(animation);
      animation.cancel?.();
    }
    for (const cancel of [...this.deferred]) cancel();
  }

  finishAll(): void {
    for (const [animation, registration] of [...this.active]) {
      if (this.active.get(animation) === registration) animation.finish?.();
    }
  }

  private start(): void {
    if (this.frame || !this.source) return;
    const frame = (delta: number) => {
      if (this.frame === frame) this.tick(delta);
    };
    this.frame = frame;
    try {
      this.source.start(frame);
    } catch (error) {
      if (this.frame === frame) this.frame = undefined;
      throw error;
    }
  }

  private stop(): void {
    if (!this.frame) return;
    this.frame = undefined;
    this.source?.stop();
  }
}
