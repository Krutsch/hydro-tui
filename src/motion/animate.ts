import type { Animation, AnimateInput, AnimateTarget } from "./animation.js";
import type { AnimationOptions } from "./types.js";
import type { MotionEngine } from "./engine.js";
import type { TerminalElement } from "../types.js";
import {
  getEngine,
  getEngineForNode,
  getHostForNode,
  isElementNode,
} from "./runtime.js";
import type { TerminalHost } from "../renderer/host.js";
import { getTheme } from "../styling/theme.js";
import { parseColor } from "./interpolate.js";

function defaultFrom(
  key: string,
  to: unknown,
  host: TerminalHost,
  node: TerminalElement,
): unknown {
  const numericDefaults: Record<string, number> = {
    opacity: 1,
    translateX: 0,
    translateY: 0,
    zIndex: 0,
    flexGrow: 0,
    flexShrink: 1,
    padding: 0,
    paddingX: 0,
    paddingY: 0,
    gap: 0,
    margin: 0,
  };
  if (key in numericDefaults) return numericDefaults[key];
  if ((key === "width" || key === "height") && typeof to === "number") {
    return host.getRenderedSize(node)[key];
  }
  if (typeof to === "string" && parseColor(to)) return to;
  return to;
}

/** Low-level explicit animation that accepts an engine/host pair. */
export function animateWithEngine(
  engine: MotionEngine,
  host: TerminalHost | undefined,
  target: unknown,
  props: AnimateInput,
  options: AnimationOptions = {},
): Animation {
  if (host && isElementNode(target)) {
    const node = target;
    const style = host.computeStyle(node) as Record<string, unknown>;
    const values = host.readValues(node) as Record<string, unknown>;
    const state: AnimateTarget = {};
    const resolvedProps: AnimateInput = {};
    const keys = Object.keys(props);
    for (const key of keys) {
      const raw = props[key];
      const resolved =
        key === "color" ||
        key === "fg" ||
        key === "bg" ||
        /Color$|^backgroundColor$/.test(key)
          ? host.resolveProperty(key, raw)
          : raw;
      resolvedProps[key] = resolved;
      state[key] =
        style[key] ?? values[key] ?? defaultFrom(key, resolved, host, node);
    }
    const originalOnUpdate = options.onUpdate;
    const originalOnComplete = options.onComplete;
    const animation = engine.animate(state, resolvedProps, {
      ...options,
      onStart: options.onStart,
      onUpdate: (progress) => {
        for (const key of keys) host.applyPresented(node, key, state[key]);
        originalOnUpdate?.(progress);
      },
      onComplete: () => {
        for (const key of keys) host.applyPresented(node, key, state[key]);
        originalOnComplete?.();
      },
    });
    // If reduced motion applied synchronously, the callbacks above ran in the
    // constructor only if options were wrapped before construction (they were).
    return animation;
  }
  return engine.animate(target as AnimateTarget, props, options);
}

/**
 * Explicitly animate properties on a terminal host node (from a ref) or on any
 * plain object. Shares the active app's motion engine when available.
 */
export function animate(
  target: unknown,
  props: AnimateInput,
  options: AnimationOptions = {},
): Animation {
  if (isElementNode(target)) {
    const host = getHostForNode(target);
    const engine = getEngineForNode(target);
    return animateWithEngine(engine, host, target, props, options);
  }
  return animateWithEngine(getEngine(), undefined, target, props, options);
}

// Keep theme module referenced for consumers that resolve semantic colors in
// custom animation wrappers without creating a hard runtime dependency.
export const defaultTheme = getTheme;
