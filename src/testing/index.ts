import {
  createTestRenderer,
  ManualClock,
  type TestRendererOptions,
} from "@opentui/core/testing";
import { OpenTUIBackend } from "../backend/opentui/adapter.js";
import { createTestAppInternal, type InternalApp } from "../app.js";
import type { AppOptions, Child } from "../types.js";

export { ManualClock, createTestRenderer };
export type { TestRendererOptions };

export interface TestAppOptions extends AppOptions {
  width?: number;
  height?: number;
  clock?: ManualClock;
  kittyKeyboard?: boolean;
  colorMode?: "truecolor" | "ansi256" | "ansi" | "none";
}

export interface TestApp extends InternalApp {
  readonly clock: ManualClock;
  readonly testRenderer: Awaited<ReturnType<typeof createTestRenderer>>;
  readonly renderer: Awaited<ReturnType<typeof createTestRenderer>>["renderer"];
  readonly mockInput: Awaited<
    ReturnType<typeof createTestRenderer>
  >["mockInput"];
  readonly mockMouse: Awaited<
    ReturnType<typeof createTestRenderer>
  >["mockMouse"];
  /** Flush pending reactive updates, advance any active motion to the current clock time, and render. */
  flush(): Promise<void>;
  /** Capture the current terminal frame as text. */
  text(): string;
  /** Capture the current terminal frame lines. */
  lines(): string[];
  /** Capture styled frame spans from OpenTUI. */
  spans(): unknown;
  /** Advance the manual clock by ms and render a frame. */
  advance(ms: number): Promise<void>;
  /** Type text into the focused input. */
  type(text: string): Promise<void>;
  /** Press a single key, named key, or combo such as "ctrl+s". */
  press(
    key: string,
    modifiers?: {
      shift?: boolean;
      ctrl?: boolean;
      meta?: boolean;
      alt?: boolean;
    },
  ): Promise<void>;
  pressEnter(modifiers?: {
    shift?: boolean;
    ctrl?: boolean;
    meta?: boolean;
  }): Promise<void>;
  pressTab(modifiers?: {
    shift?: boolean;
    ctrl?: boolean;
    meta?: boolean;
  }): Promise<void>;
  pressEscape(modifiers?: {
    shift?: boolean;
    ctrl?: boolean;
    meta?: boolean;
  }): Promise<void>;
  pressBackspace(modifiers?: {
    shift?: boolean;
    ctrl?: boolean;
    meta?: boolean;
  }): Promise<void>;
  pressArrow(
    direction: "up" | "down" | "left" | "right",
    modifiers?: { shift?: boolean; ctrl?: boolean; meta?: boolean },
  ): Promise<void>;
  click(x: number, y: number): Promise<void>;
  mouseMove(x: number, y: number): Promise<void>;
  resize(width: number, height: number): Promise<void>;
  waitFor(
    predicate: () => boolean | Promise<boolean>,
    options?: { maxPasses?: number },
  ): Promise<void>;
  mountAndFlush(build: () => Child): Promise<() => void>;
  dispose(): Promise<void>;
}

function microtasks(): Promise<void> {
  return (async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  })();
}

/**
 * Create a headless hydro-tui application backed by OpenTUI's test renderer.
 * The manual clock is wired into the motion engine so `clock.advance(ms)`
 * followed by `app.flush()` deterministically advances animation frames.
 */
export async function createTestApp(
  options: TestAppOptions = {},
): Promise<TestApp> {
  const clock = options.clock ?? new ManualClock();
  const width = typeof options.width === "number" ? options.width : 80;
  const height = typeof options.height === "number" ? options.height : 24;
  const tr = await createTestRenderer({
    width,
    height,
    clock,
    kittyKeyboard: options.kittyKeyboard ?? true,
    ...(options as TestRendererOptions),
  });
  const backend = new OpenTUIBackend(tr.renderer, {
    colorMode: options.colorMode ?? "truecolor",
    mouse: options.mouse ?? true,
  });
  const app = createTestAppInternal(backend, options) as InternalApp;

  // A frame source driven explicitly from the ManualClock at flush time. This
  // avoids real-time timers while giving exact elapsed-time deltas.
  let frameCallback: ((deltaMs: number) => void) | undefined;
  let frameActive = false;
  let lastFrameTime = clock.now();
  app.motion.setFrameSource({
    start(callback) {
      frameCallback = callback;
      frameActive = true;
      lastFrameTime = clock.now();
    },
    stop() {
      frameActive = false;
      frameCallback = undefined;
    },
  });
  app.motion.setTimers({
    setTimeout(callback, delayMs) {
      return clock.setTimeout(callback, Math.max(0, delayMs));
    },
    clearTimeout(handle) {
      clock.clearTimeout(handle as never);
    },
  });

  const tickMotion = () => {
    if (!frameActive || !frameCallback) return;
    const now = clock.now();
    const delta = now - lastFrameTime;
    lastFrameTime = now;
    if (delta > 0) {
      const callback = frameCallback;
      callback(delta);
    }
  };

  const render = async () => {
    await microtasks();
    tickMotion();
    await microtasks();
    try {
      tr.renderer.requestRender();
    } catch {
      /* renderer may be disposed */
    }
    await tr.renderOnce();
    await tr.flush();
    await microtasks();
  };

  const normalizeModifiers = (mods?: {
    shift?: boolean;
    ctrl?: boolean;
    meta?: boolean;
    alt?: boolean;
  }) => mods;

  const parseCombo = (
    key: string,
    mods?: { shift?: boolean; ctrl?: boolean; meta?: boolean; alt?: boolean },
  ) => {
    const parts = key.split("+");
    // A trailing empty part means the key itself is "+" (e.g. "ctrl++", "+").
    const trailingPlus = parts.length > 1 && parts.at(-1) === "";
    if (parts.length > 1 && (trailingPlus || parts.at(-1) !== "")) {
      const last = trailingPlus ? "+" : parts.pop()!;
      const modParts = trailingPlus ? parts.slice(0, -1) : parts;
      const next = { ...(mods ?? {}) };
      for (const part of modParts) {
        const mod = part.toLowerCase().trim();
        if (mod === "ctrl" || mod === "control") next.ctrl = true;
        else if (mod === "meta" || mod === "cmd" || mod === "command")
          next.meta = true;
        else if (mod === "alt" || mod === "option") next.alt = true;
        else if (mod === "shift") next.shift = true;
      }
      return { key: last, mods: next };
    }
    return { key, mods };
  };

  const disposeApp = app.dispose.bind(app);
  const testApp = app as TestApp & Record<string, unknown>;
  Object.defineProperties(testApp, {
    clock: { value: clock, enumerable: true },
    testRenderer: { value: tr, enumerable: true },
    renderer: { value: tr.renderer, enumerable: true },
    mockInput: { value: tr.mockInput, enumerable: true },
    mockMouse: { value: tr.mockMouse, enumerable: true },
  });

  testApp.flush = render;
  testApp.text = () => tr.captureCharFrame();
  testApp.lines = () => tr.captureCharFrame().split("\n");
  testApp.spans = () => tr.captureSpans();
  testApp.advance = async (ms: number) => {
    clock.advance(Math.max(0, ms));
    await render();
  };
  testApp.mountAndFlush = async (build: () => Child) => {
    const dispose = app.mount(build);
    await render();
    return dispose;
  };
  testApp.type = async (text: string) => {
    await tr.mockInput.typeText(text);
    await render();
  };
  testApp.pressEnter = async (modifiers) => {
    tr.mockInput.pressEnter(modifiers);
    await render();
  };
  testApp.pressTab = async (modifiers) => {
    tr.mockInput.pressTab(modifiers);
    await render();
  };
  testApp.pressEscape = async (modifiers) => {
    tr.mockInput.pressEscape(modifiers);
    await render();
  };
  testApp.pressBackspace = async (modifiers) => {
    tr.mockInput.pressBackspace(modifiers);
    await render();
  };
  testApp.pressArrow = async (direction, modifiers) => {
    tr.mockInput.pressArrow(direction, modifiers);
    await render();
  };
  testApp.press = async (
    rawKey: string,
    rawMods?: {
      shift?: boolean;
      ctrl?: boolean;
      meta?: boolean;
      alt?: boolean;
    },
  ) => {
    const { key, mods } = parseCombo(rawKey, rawMods);
    const lower = key.toLowerCase();
    const resolvedMods = normalizeModifiers(mods);
    // The mock kitty encoder has no separate Alt bit (meta is the Alt bit),
    // and hydro-tui canonicalizes alt/meta to one token, so fold alt→meta.
    const mapped = mods?.alt
      ? { ...resolvedMods, meta: true, alt: undefined }
      : resolvedMods;
    if (lower === "enter" || lower === "return")
      tr.mockInput.pressEnter(mapped);
    else if (lower === "tab") tr.mockInput.pressTab(mapped);
    else if (lower === "escape" || lower === "esc")
      tr.mockInput.pressEscape(mapped);
    else if (lower === "backspace") tr.mockInput.pressBackspace(mapped);
    else if (
      lower === "up" ||
      lower === "down" ||
      lower === "left" ||
      lower === "right"
    ) {
      tr.mockInput.pressArrow(lower, mapped);
    } else if (lower === "home") {
      tr.mockInput.pressKey("HOME" as never, mapped);
    } else if (lower === "end") {
      tr.mockInput.pressKey("END" as never, mapped);
    } else if (lower === "delete") {
      tr.mockInput.pressKey("DELETE" as never, mapped);
    } else if (lower === "space") {
      tr.mockInput.pressKey(" ", mapped);
    } else if (lower === "ctrl+c" || (lower === "c" && resolvedMods?.ctrl)) {
      tr.mockInput.pressKey("c", { ...resolvedMods, ctrl: true });
    } else {
      tr.mockInput.pressKey(key as never, mapped);
    }
    await render();
  };
  testApp.click = async (x: number, y: number) => {
    await tr.mockMouse.click(x, y);
    await render();
  };
  testApp.mouseMove = async (x: number, y: number) => {
    await tr.mockMouse.moveTo(x, y);
    await render();
  };
  testApp.resize = async (w: number, h: number) => {
    tr.resize(w, h);
    await render();
  };
  testApp.waitFor = async (predicate, opts = {}) => {
    const maxPasses = opts.maxPasses ?? 100;
    for (let i = 0; i < maxPasses; i++) {
      await render();
      if (await predicate()) return;
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    throw new Error(`waitFor timed out after ${maxPasses} passes`);
  };
  testApp.dispose = async () => {
    try {
      disposeApp();
    } finally {
      await tr.dispose();
    }
  };

  app.on("exit", () => {
    frameActive = false;
    frameCallback = undefined;
  });
  await microtasks();
  return testApp as TestApp;
}

/** Convenience helper: mount a builder and return the test app. */
export async function renderTestApp(
  build: () => Child,
  options: TestAppOptions = {},
): Promise<TestApp> {
  const app = await createTestApp(options);
  app.mount(build);
  await app.flush();
  return app;
}

export default createTestApp;
