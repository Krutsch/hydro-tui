import type { TerminalElement } from "../types.js";
import type { TransitionEffect } from "./types.js";
import type { Animation } from "./animation.js";
import type { MotionEngine } from "./engine.js";
import { createPlayable } from "./transitions.js";
import { getEngine, getEngineForNode } from "./runtime.js";
import { isElementNode } from "./runtime.js";

export interface Playable {
  play(): Promise<void> | void | unknown;
  readonly finished?: Promise<void>;
  readonly duration?: number;
  readonly delay?: number;
  reverse?(): unknown;
  cancel?(): unknown;
  finish?(): unknown;
}

export type Step =
  | Playable
  | (() => Playable | Promise<void> | TerminalElement | void)
  | Promise<void>;

async function runStep(step: Step): Promise<void> {
  const value: unknown = typeof step === "function" ? step() : step;
  if (value && typeof (value as PromiseLike<unknown>).then === "function") {
    await value;
    return;
  }
  if (value && typeof value === "object" && "play" in (value as object)) {
    const playable = value as Playable;
    const played = playable.play();
    if (played && typeof (played as PromiseLike<void>).then === "function")
      await played;
    else if (playable.finished) await playable.finished;
    return;
  }
  if (isElementNode(value)) return;
}

/** Runs steps one after another. */
export async function sequence(...steps: Step[]): Promise<void> {
  for (const step of steps) await runStep(step);
}

/** Runs all steps concurrently. */
export async function parallel(...steps: Step[]): Promise<void> {
  await Promise.all(steps.map((step) => runStep(step)));
}

export interface StaggerOptions {
  delay?: number;
  duration?: number;
  reducedMotion?: boolean;
  direction?: "enter" | "exit";
}

async function runDelayed(engine: MotionEngine, delay: number, step: Step) {
  if (delay > 0 && !engine.reducedMotion) {
    const ready = Promise.withResolvers<boolean>();
    engine.defer(
      () => ready.resolve(true),
      delay,
      () => ready.resolve(false),
    );
    if (!(await ready.promise)) return;
  }
  await runStep(step);
}

/** Animates a list of nodes with a per-item delay. */
export async function stagger(
  items: readonly (TerminalElement | (() => Playable | Promise<void>))[],
  effect:
    | TransitionEffect
    | ((item: TerminalElement, index: number) => Playable | Promise<void>),
  options: StaggerOptions = {},
): Promise<void> {
  const delay = options.delay ?? 40;
  const steps: Step[] = items.map((item, index) => {
    const waitMs = options.reducedMotion ? 0 : index * delay;
    if (typeof item === "function") {
      return () => runDelayed(getEngine(), waitMs, item);
    }
    if (typeof effect === "function") {
      return () =>
        runDelayed(getEngineForNode(item), waitMs, () => effect(item, index));
    }
    const playback = createPlayable(
      item,
      effect,
      options.direction ?? "enter",
      {
        delay: index * delay,
        duration: options.duration,
        reducedMotion: options.reducedMotion,
      },
    );
    return playback;
  });
  await Promise.all(steps.map((step) => runStep(step)));
}

interface TimelineEntry {
  at: number;
  step: Step;
}

export interface Timeline {
  at(time: number, step: Step): Timeline;
  play(): Promise<void>;
  readonly duration: number;
}

/** Compose effects on a single timeline. All times are milliseconds. */
export function timeline(): Timeline {
  const entries: TimelineEntry[] = [];
  let duration = 0;

  const api: Timeline = {
    get duration() {
      return duration;
    },
    at(time: number, step: Step) {
      const at = Math.max(0, time);
      entries.push({ at, step });
      duration = Math.max(duration, at);
      if (step && typeof step === "object" && "duration" in step) {
        const playable = step as Playable;
        duration = Math.max(
          duration,
          at + (playable.delay ?? 0) + (playable.duration ?? 0),
        );
      }
      return api;
    },
    async play() {
      if (entries.length === 0) return;
      const ordered = entries.toSorted((a, b) => a.at - b.at);
      const started = new Set<TimelineEntry>();
      const pending: Promise<void>[] = [];
      const failed = Promise.withResolvers<never>();
      const startDue = (time: number) => {
        for (const entry of ordered) {
          if (entry.at <= time + 0.0001 && !started.has(entry)) {
            started.add(entry);
            const step = runStep(entry.step);
            // Report failures while the timeline clock is still running.
            void step.catch(failed.reject);
            pending.push(step);
          }
        }
      };
      let driver: Animation | undefined;
      const run = async () => {
        startDue(0);
        if (duration > 0) {
          const engine = getEngine();
          if (engine.reducedMotion) {
            startDue(duration);
          } else {
            const clock = { time: 0 };
            driver = engine.animate(
              clock,
              { time: duration },
              {
                duration,
                easing: "linear",
                onUpdate: () => startDue(clock.time),
              },
            );
            await driver.finished;
            if (!driver.cancelled) startDue(duration);
          }
        }
        await Promise.all(pending);
      };
      try {
        await Promise.race([failed.promise, run()]);
      } finally {
        driver?.cancel();
      }
    },
  };
  return api;
}

export function isPlayable(value: unknown): value is Playable {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Playable).play === "function"
  );
}
