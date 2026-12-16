import { MotionEngine, type FrameSource } from "./engine.js";
import { getAmbientApp, getNodeApp } from "../context.js";
import { getHostForApp } from "../context.js";
import type { TerminalElement, TerminalNode } from "../types.js";

let sharedEngine: MotionEngine | undefined;
let sharedSource: FrameSource | undefined;
let timer: ReturnType<typeof setInterval> | undefined;

function createFallbackSource(): FrameSource {
  let last = 0;
  return {
    start(callback) {
      last = performance.now();
      if (timer !== undefined) return;
      timer = setInterval(() => {
        const now = performance.now();
        const delta = now - last;
        last = now;
        callback(delta);
      }, 16);
    },
    stop() {
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    },
  };
}

export function getSharedEngine(): MotionEngine {
  if (!sharedEngine) {
    sharedEngine = new MotionEngine({
      fps: Number(process.env.HYDRO_TUI_FPS ?? 30),
      reducedMotion:
        process.env.NO_MOTION === "1" ||
        process.env.HYDRO_TUI_REDUCED_MOTION === "1",
    });
    sharedSource = createFallbackSource();
    sharedEngine.setFrameSource(sharedSource);
  }
  return sharedEngine;
}

export function getEngineForNode(node?: TerminalNode): MotionEngine {
  if (node) {
    const app = getNodeApp(node);
    if (app) return app.motion;
  }
  const ambient = getAmbientApp();
  if (ambient) return ambient.motion;
  return getSharedEngine();
}

export function getEngine(): MotionEngine {
  const ambient = getAmbientApp();
  return ambient ? ambient.motion : getSharedEngine();
}

export function getHostForNode(node: TerminalNode) {
  const app = getNodeApp(node) ?? getAmbientApp();
  return app ? getHostForApp(app) : undefined;
}

export function isElementNode(value: unknown): value is TerminalElement {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { kind?: unknown }).kind === "element"
  );
}
