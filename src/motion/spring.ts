import type { SpringConfig } from "./types.js";

export interface SpringOptions extends SpringConfig {}
export interface SpringPreset extends SpringConfig {
  kind: "spring";
}
export type SpringFactory = ((options?: SpringOptions) => SpringPreset) & {
  gentle(): SpringPreset;
  snappy(): SpringPreset;
  bouncy(): SpringPreset;
  smooth(): SpringPreset;
  stiff(): SpringPreset;
};

const presets: Record<string, SpringPreset> = {
  gentle: { kind: "spring", stiffness: 120, damping: 14, mass: 1 },
  snappy: { kind: "spring", stiffness: 280, damping: 24, mass: 1 },
  bouncy: { kind: "spring", stiffness: 300, damping: 10, mass: 1 },
  smooth: { kind: "spring", stiffness: 100, damping: 20, mass: 1 },
  stiff: { kind: "spring", stiffness: 420, damping: 32, mass: 1 },
};

export function isSpringConfig(value: unknown): value is SpringPreset {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as SpringPreset).kind === "spring"
  );
}

export function createSpring(options: SpringOptions = {}): SpringPreset {
  return { ...options, kind: "spring" };
}

/** Shared spring definition used by implicit animations and transition presets. */
export const spring = createSpring as SpringFactory;
spring.gentle = () => ({ ...presets.gentle! });
spring.snappy = () => ({ ...presets.snappy! });
spring.bouncy = () => ({ ...presets.bouncy! });
spring.smooth = () => ({ ...presets.smooth! });
spring.stiff = () => ({ ...presets.stiff! });

export interface SpringState {
  value: number;
  velocity: number;
}

/**
 * Advances a damped spring with fixed sub-steps. This mirrors Harmonica's
 * frequency/damping model while keeping explicit mass and stiffness controls.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  dtMs: number,
  config: SpringConfig = {},
): SpringState {
  const stiffness = Math.max(1e-3, config.stiffness ?? 170);
  const damping = Math.max(1e-3, config.damping ?? 26);
  const mass = Math.max(1e-3, config.mass ?? 1);
  let value = state.value;
  let velocity = state.velocity;
  let remaining = Math.max(0, dtMs) / 1000;
  const maxStep = 1 / 240;
  while (remaining > 0) {
    const step = Math.min(maxStep, remaining);
    const force = -stiffness * (value - target) - damping * velocity;
    velocity += (force / mass) * step;
    value += velocity * step;
    remaining -= step;
  }
  if (config.overshootClamping) {
    if (value > target && velocity > 0) {
      value = target;
      velocity = 0;
    }
    if (value < target && velocity < 0) {
      value = target;
      velocity = 0;
    }
  }
  const restDelta = config.restDelta ?? 0.001;
  const restSpeed = config.restSpeed ?? 0.01;
  if (Math.abs(value - target) < restDelta && Math.abs(velocity) < restSpeed) {
    value = target;
    velocity = 0;
  }
  return { value, velocity };
}

/** Analytic overdamped/critically damped helpers are useful for duration-based spring presets. */
export function springProgress(
  elapsedMs: number,
  config: SpringConfig = {},
): number {
  const stiffness = config.stiffness ?? 170;
  const damping = config.damping ?? 26;
  const mass = config.mass ?? 1;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const t = Math.max(0, elapsedMs) / 1000;
  let x: number;
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    x =
      Math.exp(-zeta * w0 * t) *
      (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  } else if (zeta === 1) {
    x = Math.exp(-w0 * t) * (1 + w0 * t);
  } else {
    const root = Math.sqrt(zeta * zeta - 1);
    const r1 = -w0 * (zeta - root);
    const r2 = -w0 * (zeta + root);
    x = (r1 * Math.exp(r2 * t) - r2 * Math.exp(r1 * t)) / (r1 - r2);
  }
  return 1 - x;
}
