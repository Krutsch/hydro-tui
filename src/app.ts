import { EventEmitter } from "node:events";
import {
  createRenderer,
  reactive,
  getValue,
  unset,
  type RendererBlock,
  type ReactiveSignal,
} from "hydro-js/renderer";
import { ScrollBoxRenderable, type CliRenderer } from "@opentui/core";
import { OpenTUIBackend } from "./backend/opentui/adapter.js";
import {
  createTerminalHost,
  type HostRuntime,
  type TerminalHost,
} from "./renderer/host.js";
import { MotionEngine } from "./motion/engine.js";
import { animateWithEngine } from "./motion/animate.js";
import { getSharedEngine } from "./motion/runtime.js";
import type { AnimationOptions } from "./motion/types.js";
import { getTheme, normalizeTheme } from "./styling/theme.js";
import {
  runWithApp,
  getCurrentApp,
  getAmbientApp,
  setAmbientApp,
  registerAppHost,
} from "./context.js";
import { normalizedChildren } from "./jsx.js";
import { resolveComponent } from "./components/registry.js";
import type {
  App,
  AppOptions,
  Backend,
  Child,
  Component,
  FocusGroup,
  KeyEventLike,
  LooseProps,
  ReadableSignal,
  TerminalElement,
  TerminalNode,
  TerminalRoot,
  Theme,
} from "./types.js";
import type { RendererHost } from "hydro-js/renderer";

interface FocusEntry {
  node: TerminalElement;
  id: string;
  group?: string;
  order: number;
  disabled: () => boolean;
  sequence: number;
}

export interface InternalApp extends App {
  readonly host: TerminalHost;
  readonly focusManager: FocusManager;
  interceptKey(listener: (event: KeyEventLike) => boolean): () => void;
  setBackend(backend: Backend): void;
  dispose(): void;
}

export { getHostForApp } from "./context.js";

export class FocusManager {
  private readonly entries = new Map<TerminalElement, FocusEntry>();
  private sequence = 0;
  private current?: FocusEntry;
  private trapRoot?: TerminalElement;
  private readonly backend: () => OpenTUIBackend;
  readonly id: ReactiveSignal<string | undefined>;
  private readonly listeners = new Set<(id: string | undefined) => void>();

  constructor(backend: () => OpenTUIBackend, initial?: string) {
    this.backend = backend;
    this.id = reactive<string | undefined>(initial);
  }

  register(
    node: TerminalElement,
    meta: {
      id: string;
      group?: string;
      order: number;
      disabled: () => boolean;
    },
  ): void {
    const existing = this.entries.get(node);
    if (existing) {
      existing.id = meta.id;
      existing.group = meta.group;
      existing.order = meta.order;
      existing.disabled = meta.disabled;
    } else {
      this.entries.set(node, {
        node,
        id: meta.id,
        group: meta.group,
        order: meta.order,
        disabled: meta.disabled,
        sequence: ++this.sequence,
      });
    }
  }

  unregister(node: TerminalElement): void {
    const entry = this.entries.get(node);
    if (!entry) return;
    if (this.current === entry) this.adopt(undefined);
    this.entries.delete(node);
  }

  private containsNode(root: TerminalElement, node: TerminalElement): boolean {
    let current: TerminalNode | null | undefined = node;
    while (current) {
      if (current === root) return true;
      current = current.parent;
    }
    return false;
  }

  /** Restrict Tab traversal to a subtree (e.g. an open modal). */
  setTrap(root: TerminalElement | null): void {
    this.trapRoot = root ?? undefined;
  }

  /** Focus the first enabled entry inside `root`, if any. */
  focusFirstIn(root: TerminalElement): boolean {
    const entry = this.ordered().find(
      (e) => this.containsNode(root, e.node) && !e.disabled(),
    );
    if (!entry) return false;
    this.focusEntry(entry);
    return true;
  }

  contains(root: TerminalElement, node: TerminalElement): boolean {
    return this.containsNode(root, node);
  }

  private ordered(group?: string): FocusEntry[] {
    return [...this.entries.values()]
      .filter((entry) => group === undefined || entry.group === group)
      .filter(
        (entry) =>
          this.trapRoot === undefined ||
          this.containsNode(this.trapRoot, entry.node),
      )
      .sort((a, b) => a.order - b.order || a.sequence - b.sequence);
  }

  adopt(node: TerminalElement | undefined): void {
    if (node) {
      const entry = this.entries.get(node);
      if (!entry) return;
      if (this.current === entry) return;
      this.current = entry;
      this.setId(entry.id);
    } else {
      this.current = undefined;
      this.setId(undefined);
    }
  }

  private setId(id: string | undefined) {
    this.id(id);
    for (const listener of [...this.listeners]) listener(id);
  }

  focusEntry(entry: FocusEntry | undefined): void {
    if (!entry || entry.disabled()) return;
    if (this.current?.node === entry.node) return;
    const previous = this.current;
    this.current = entry;
    if (previous) this.backend().blur(previous.node);
    this.backend().focus(entry.node);
    this.setId(entry.id);
  }

  set(id: string): void {
    this.focusEntry(
      this.ordered().find((entry) => entry.id === id && !entry.disabled()),
    );
  }

  /**
   * The current entry if it is still focusable. Entries that became
   * hidden/disabled (closed palette, inactive screen) report no current
   * focus instead of stranding it on an invisible element.
   */
  private activeCurrent(): FocusEntry | undefined {
    return this.current && !this.current.disabled() ? this.current : undefined;
  }

  next(group?: string): void {
    const list = this.ordered(group).filter((entry) => !entry.disabled());
    if (list.length === 0) return;
    const current = this.activeCurrent();
    const index = current ? list.indexOf(current) : -1;
    this.focusEntry(list[(index + 1) % list.length]);
  }

  previous(group?: string): void {
    const list = this.ordered(group).filter((entry) => !entry.disabled());
    if (list.length === 0) return;
    const current = this.activeCurrent();
    const index = current ? list.indexOf(current) : 0;
    this.focusEntry(list[(index - 1 + list.length) % list.length]);
  }

  private absoluteRect(
    node: TerminalElement,
  ): { x: number; y: number; width: number; height: number } | undefined {
    const renderable = this.backend().getRenderable(node) as
      | {
          x?: unknown;
          y?: unknown;
          width?: unknown;
          height?: unknown;
          parent?: unknown;
        }
      | undefined;
    if (!renderable) return undefined;
    let x = 0;
    let y = 0;
    let width = 0;
    let height = 0;
    let current: typeof renderable = renderable;
    let depth = 0;
    while (current && depth++ < 64) {
      x += typeof current.x === "number" ? current.x : 0;
      y += typeof current.y === "number" ? current.y : 0;
      if (depth === 1) {
        width = typeof current.width === "number" ? current.width : 0;
        height = typeof current.height === "number" ? current.height : 0;
      }
      current = current.parent as typeof renderable;
    }
    return { x, y, width, height };
  }

  /** Move focus spatially (arrow keys) to the best candidate in `direction`. */
  directional(direction: "up" | "down" | "left" | "right"): void {
    const list = this.ordered().filter((entry) => !entry.disabled());
    if (list.length === 0) return;
    const current = this.activeCurrent();
    if (!current) {
      this.focusEntry(list[0]);
      return;
    }
    const cur = this.absoluteRect(current.node);
    if (!cur || (cur.width === 0 && cur.height === 0)) {
      if (direction === "down" || direction === "right") this.next();
      else this.previous();
      return;
    }
    const cx = cur.x + cur.width / 2;
    const cy = cur.y + cur.height / 2;
    let best: FocusEntry | undefined;
    let bestScore = Infinity;
    for (const entry of list) {
      if (entry === current) continue;
      const rect = this.absoluteRect(entry.node);
      if (!rect) continue;
      const ex = rect.x + rect.width / 2;
      const ey = rect.y + rect.height / 2;
      let primary: number;
      let perpendicular: number;
      if (direction === "right") {
        primary = rect.x - (cur.x + cur.width);
        perpendicular = Math.abs(ey - cy);
        if (ex <= cx) continue;
      } else if (direction === "left") {
        primary = cur.x - (rect.x + rect.width);
        perpendicular = Math.abs(ey - cy);
        if (ex >= cx) continue;
      } else if (direction === "down") {
        primary = rect.y - (cur.y + cur.height);
        perpendicular = Math.abs(ex - cx);
        if (ey <= cy) continue;
      } else {
        primary = cur.y - (rect.y + rect.height);
        perpendicular = Math.abs(ex - cx);
        if (ey >= cy) continue;
      }
      const score = Math.max(0, primary) + perpendicular * 2;
      if (score < bestScore) {
        bestScore = score;
        best = entry;
      }
    }
    if (best) this.focusEntry(best);
  }

  clear(): void {
    const previous = this.current;
    this.current = undefined;
    if (previous) this.backend().blur(previous.node);
    this.setId(undefined);
  }

  currentId(): string | undefined {
    return this.activeCurrent()?.id;
  }
  currentEntry(): FocusEntry | undefined {
    return this.activeCurrent();
  }
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  screenRect(node: TerminalElement) {
    const renderable = this.backend().getRenderable(node);
    return renderable
      ? {
          x: renderable.x,
          y: renderable.y,
          width: renderable.width,
          height: renderable.height,
        }
      : undefined;
  }
  scrollChildIntoView(
    container: TerminalElement,
    child: TerminalElement,
  ): void {
    const scrollbox = this.backend().getRenderable(container);
    const renderable = this.backend().getRenderable(child);
    if (scrollbox instanceof ScrollBoxRenderable && renderable)
      scrollbox.scrollChildIntoView(renderable);
  }
  findNode(id: string): TerminalElement | undefined {
    return this.ordered().find((entry) => entry.id === id)?.node;
  }
  entryFor(node: TerminalElement): FocusEntry | undefined {
    return this.entries.get(node);
  }
  focusNode(node: TerminalElement): void {
    this.focusEntry(this.entries.get(node));
  }

  createGroup(name?: string): FocusGroup {
    const current = reactive<string | undefined>(undefined);
    const update = (id: string | undefined) => {
      const entry =
        id === undefined
          ? undefined
          : [...this.entries.values()].find((e) => e.id === id);
      const next =
        entry && (name === undefined || entry.group === name) ? id : undefined;
      if (getValue(current) !== next) current(next);
    };
    this.listeners.add(update);
    return {
      next: () => this.next(name),
      previous: () => this.previous(name),
      focus: (id) => {
        const entry = [...this.entries.values()].find(
          (e) => e.id === id && (name === undefined || e.group === name),
        );
        if (entry) this.focusEntry(entry);
      },
      current,
    };
  }
}

/** Pick a light/dark default theme from the COLORFGBG terminal hint. */
export function defaultThemeNameFromColorFgbg(
  env: Record<string, string | undefined> = process.env,
): string {
  const raw = env.COLORFGBG;
  if (!raw) return "dark";
  const parts = raw
    .split(";")
    .map((p) => Number.parseInt(p.trim(), 10))
    .filter((n) => Number.isFinite(n));
  const bg = parts.length >= 2 ? parts[1] : parts[0];
  if (bg === undefined) return "dark";
  return bg === 7 || bg === 15 || bg >= 244 ? "light" : "dark";
}

function runCleanup(...steps: (() => void)[]): void {
  const errors: unknown[] = [];
  for (const step of steps) {
    try {
      step();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1)
    throw new AggregateError(errors, "Application cleanup failed");
}

export function createAppInternal(
  backend: OpenTUIBackend,
  options: AppOptions = {},
): InternalApp {
  const emitter = new EventEmitter();
  let currentTheme = normalizeTheme(
    getTheme(
      options.theme ??
        process.env.HYDRO_TUI_THEME ??
        defaultThemeNameFromColorFgbg(),
    ),
  );
  const themeSignal = reactive<Theme | undefined>(currentTheme);
  const theme = {
    get: () => getValue(themeSignal) ?? currentTheme,
    set(next: string | Theme) {
      currentTheme = normalizeTheme(
        typeof next === "string" ? getTheme(next) : next,
      );
      if (options.motion?.duration === undefined)
        motion.defaultDuration = currentTheme.motion?.normal ?? 200;
      themeSignal(currentTheme);
      host.restyleAll();
      emitter.emit("theme", currentTheme);
    },
    signal: themeSignal as ReadableSignal<Theme | undefined>,
  };
  const widthSignal = reactive(backend.width);
  const heightSignal = reactive(backend.height);
  const focusManager = new FocusManager(() => backend);
  const reducedMotion =
    options.motion?.reducedMotion ??
    (process.env.NO_MOTION === "1" ||
      process.env.HYDRO_TUI_REDUCED_MOTION === "1");
  const motion = new MotionEngine({
    fps: options.motion?.fps ?? 30,
    reducedMotion,
    duration: options.motion?.duration ?? currentTheme.motion?.normal ?? 200,
  });
  let frameStop: (() => void) | undefined;
  const frameSource = {
    start(callback: (deltaMs: number) => void) {
      frameStop = backend.onFrame(
        callback,
        () => motion.activeCount > 0,
        motion.fps,
      );
    },
    stop() {
      frameStop?.();
      frameStop = undefined;
    },
  };
  motion.setFrameSource(frameSource);

  let disposed = false;
  let mountedDisposer: (() => void) | undefined;
  let exiting = false;
  const exitResolvers = Promise.withResolvers<number>();
  const exitPromise = exitResolvers.promise;
  const resolveExit = exitResolvers.resolve;
  const runtime = {
    backend,
    motion,
    getApp: () => app,
    getTheme: () => theme.get(),
    getCapabilities: () => ({ colorMode: backend.capabilities().colorMode }),
    onFocus(node: TerminalElement) {
      focusManager.adopt(node);
      emitter.emit("focus", node);
    },
    onBlur(node: TerminalElement) {
      const entry = focusManager.entryFor(node);
      if (entry && focusManager.currentEntry() === entry)
        focusManager.adopt(undefined);
      emitter.emit("blur", node);
    },
    requestFocus(node: TerminalElement) {
      focusManager.focusNode(node);
    },
    onDirectionalNavigation(direction: "up" | "down" | "left" | "right") {
      focusManager.directional(direction);
    },
    registerFocusable(
      node: TerminalElement,
      meta: {
        id: string;
        group?: string;
        order: number;
        disabled: () => boolean;
      },
    ) {
      focusManager.register(node, meta);
    },
    unregisterFocusable(node: TerminalElement) {
      focusManager.unregister(node);
    },
  };

  const host = createTerminalHost(runtime as unknown as HostRuntime);
  const ui = createRenderer<
    TerminalRoot,
    TerminalElement,
    TerminalNode,
    TerminalNode
  >(
    host.host as RendererHost<
      TerminalRoot,
      TerminalElement,
      TerminalNode,
      TerminalNode
    >,
  );

  function resolveChild(value: unknown): Child {
    if (value === undefined || value === null || typeof value === "boolean")
      return value as Child;
    return value as Child;
  }

  function renderComponent(
    component: Component<LooseProps>,
    props?: Record<string, unknown> | null,
    children: Child[] = [],
  ): Child {
    if ((component as { $$typeof?: symbol }).$$typeof !== undefined)
      throw new Error(
        "React elements are not supported; use Hydro JSX with hydro-tui's h factory",
      );
    const inputProps: Record<string, unknown> = { ...(props ?? {}) };
    if (children.length === 1) inputProps.children = children[0];
    else if (children.length > 1) inputProps.children = children;
    else if (!("children" in inputProps))
      inputProps.children = normalizedChildren(children);
    return resolveChild(component(inputProps));
  }

  function h(
    tag: string | Component<LooseProps> | symbol,
    props?: Record<string, unknown> | null,
    ...children: Child[]
  ): Child {
    return runWithApp(app, () => {
      if (tag === Symbol.for("hydro-tui.Fragment") || tag === "Fragment")
        return normalizedChildren(children) ?? null;
      if (typeof tag === "function")
        return renderComponent(tag, props, children);
      if (typeof tag !== "string")
        throw new TypeError(
          "hydro-tui tags must be strings or function components",
        );
      const builtin = resolveComponent(tag);
      if (builtin) return renderComponent(builtin, props, children);
      return ui.h(tag, props, ...children);
    });
  }

  function bind(
    source: ReadableSignal<unknown>,
    project?: (value: unknown) => unknown,
  ) {
    return runWithApp(app, () =>
      project ? ui.bind(source, project) : ui.bind(source),
    );
  }

  function block<Value>(
    source: ReadableSignal<Value>,
    build: (value: Value | undefined) => Child,
  ): RendererBlock<TerminalElement> {
    return ui.block(source, (value) => runWithApp(app, () => build(value)));
  }

  function mount(build: () => Child): () => void {
    if (disposed || exiting) throw new Error("Application is destroyed");
    if (mountedDisposer)
      throw new Error("Application already has a mounted root");
    const dispose = ui.mount(host.root, () => runWithApp(app, () => build()));
    const unmountRoot = () => {
      if (mountedDisposer !== unmountRoot) return;
      mountedDisposer = undefined;
      dispose();
    };
    mountedDisposer = unmountRoot;
    emitter.emit("mount");
    return unmountRoot;
  }

  function unmount(): void {
    mountedDisposer?.();
    emitter.emit("unmount");
  }

  function exit(code = 0): void {
    if (exiting) return;
    exiting = true;
    try {
      runCleanup(
        offResize,
        offKey,
        () => emitter.emit("exit", code),
        () => motion.clear(),
        unmount,
        () => {
          if (backend.started) getSharedEngine().clear();
        },
        () => backend.destroy(),
      );
    } finally {
      resolveExit(code);
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    runCleanup(
      () => exit(),
      () => host.disposeAll(),
      () => motion.setFrameSource(undefined),
    );
  }

  function keymap(
    bindings: Record<string, (event: KeyEventLike) => void>,
  ): () => void {
    const normalized = new Map<string, (event: KeyEventLike) => void>();
    for (const [combo, handler] of Object.entries(bindings))
      normalized.set(normalizeCombo(combo), handler);
    const listener = (event: KeyEventLike) => {
      const key = eventKey(event);
      // Never steal plain single-character keys (e.g. "q") from text entry:
      // the focused input/textarea/password must receive them as text.
      if (!event.ctrl && !event.meta && !event.alt && key.length === 1) {
        const tag = focusManager.currentEntry()?.node.tag;
        if (tag === "input" || tag === "textarea" || tag === "password")
          return false;
      }
      const handler = normalized.get(key);
      if (!handler) return false;
      handler(event);
      event.preventDefault();
      event.stopPropagation();
      return true;
    };
    keyListeners.add(listener);
    return () => keyListeners.delete(listener);
  }

  const keyListeners = new Set<(event: KeyEventLike) => boolean>();
  const keyInterceptors = new Set<(event: KeyEventLike) => boolean>();
  const offKey = backend.onKey((event) => {
    for (const interceptor of [...keyInterceptors].reverse()) {
      if (interceptor(event)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    // Let keymaps run before default Tab traversal. Inputs still receive their key events.
    for (const listener of [...keyListeners]) if (listener(event)) return;
    if (
      (event.name === "up" ||
        event.name === "down" ||
        event.name === "left" ||
        event.name === "right") &&
      !focusManager.currentEntry() &&
      !event.composing
    ) {
      focusManager.directional(event.name as "up" | "down" | "left" | "right");
      // Consume the keypress so OpenTUI does not redispatch it to the
      // newly focused element (which would move focus a second time).
      event.preventDefault();
    } else if (event.name === "tab" && !event.ctrl && !event.meta) {
      event.preventDefault();
      if (event.shift) focusManager.previous();
      else focusManager.next();
    } else if (
      event.name === "c" &&
      event.ctrl &&
      options.exitOnCtrlC !== false
    ) {
      event.preventDefault();
      exit(130);
    }
  });

  const offResize = backend.onResize((width, height) => {
    widthSignal(width);
    heightSignal(height);
    const caps = backend.capabilities();
    void caps;
    emitter.emit("resize", width, height);
  });
  const app = {
    h: h as App["h"],
    bind: bind as App["bind"],
    block,
    reactive,
    getValue,
    unset,
    mount,
    unmount,
    exit,
    width: widthSignal as ReadableSignal<number>,
    height: heightSignal as ReadableSignal<number>,
    get capabilities() {
      return backend.capabilities();
    },
    motion,
    theme,
    focus: Object.assign(
      {
        next: (group?: string) => focusManager.next(group),
        previous: (group?: string) => focusManager.previous(group),
        set: (id: string) => focusManager.set(id),
        clear: () => focusManager.clear(),
        current: () => focusManager.currentId(),
      },
      {
        id: focusManager.id as ReadableSignal<string | undefined>,
        group: (name?: string) => focusManager.createGroup(name),
      },
    ),
    keymap,
    animate(
      target: unknown,
      props: Record<string, unknown>,
      options?: AnimationOptions,
    ) {
      return animateWithEngine(motion, host, target, props, options);
    },
    copy(text: string) {
      return backend.copy?.(text) ?? false;
    },
    beep() {
      backend.beep?.();
    },
    on(event: string, handler: (...args: unknown[]) => void) {
      emitter.on(event, handler);
      return () => emitter.off(event, handler);
    },
    events: emitter,
    backend,
    root: host.root,
    readExit: () => exitPromise,
    get exiting() {
      return exiting;
    },
    get host() {
      return host;
    },
    get focusManager() {
      return focusManager;
    },
    interceptKey(listener: (event: KeyEventLike) => boolean) {
      keyInterceptors.add(listener);
      return () => keyInterceptors.delete(listener);
    },
    setBackend(next: Backend) {
      backend = next as OpenTUIBackend;
    },
  } as unknown as InternalApp;

  app.dispose = () => {
    try {
      dispose();
    } finally {
      if (getAmbientApp() === app) setAmbientApp(undefined);
    }
  };
  registerAppHost(app, host);
  setAmbientApp(app);
  return app;
}

export async function createApp(
  options: AppOptions = {},
): Promise<InternalApp> {
  if (
    !options.backend &&
    !options.renderer &&
    (options.output === "plain" ||
      (options.output !== "terminal" && !process.stdout.isTTY))
  ) {
    const { createPlainApp } = await import("./plain.js");
    return createPlainApp(options);
  }
  let backend: OpenTUIBackend;
  let renderer: CliRenderer;
  if (options.backend) {
    backend = options.backend as unknown as OpenTUIBackend;
    renderer = backend.renderer;
  } else {
    let configRenderer = options.renderer as CliRenderer | undefined;
    if (!configRenderer) {
      const { createCliRenderer } = await import("@opentui/core");
      const hasExplicitColor = options.renderer === undefined;
      void hasExplicitColor;
      configRenderer = await createCliRenderer({
        screenMode: options.screenMode ?? "alternate-screen",
        footerHeight: options.footerHeight,
        maxFps: options.maxFps ?? 600,
        targetFps: options.targetFps,
        exitOnCtrlC: false,
        useMouse: options.mouse ?? true,
        width: typeof options.width === "number" ? options.width : undefined,
        height: typeof options.height === "number" ? options.height : undefined,
        useKittyKeyboard: { disambiguate: true, alternateKeys: true },
        ...(
          options as AppOptions & {
            rendererOptions?: Record<string, unknown>;
          }
        ).rendererOptions,
      });
    }
    renderer = configRenderer;
    const colorMode = process.env.NO_COLOR ? "none" : "truecolor";
    backend = new OpenTUIBackend(renderer, {
      colorMode,
      mouse: options.mouse ?? true,
    });
  }
  const app = createAppInternal(backend, {
    ...options,
    theme: options.theme,
    motion: {
      fps: options.motion?.fps ?? Number(process.env.HYDRO_TUI_FPS ?? 30),
      reducedMotion: options.motion?.reducedMotion,
      duration: options.motion?.duration,
    },
  });
  if (typeof options.theme === "object" && options.theme !== null)
    app.theme.set(options.theme);
  if (options.backend === undefined) {
    backend.start?.();
    // Raw-mode terminals do not deliver SIGINT for Ctrl+C (handled as a key
    // event instead), but external termination (kill, hangup, IDE stop)
    // still needs to restore the terminal. Exit through the normal path so
    // the alternate screen is torn down, then force-exit shortly after in
    // case anything keeps the event loop alive.
    const onSignal = (signal: NodeJS.Signals) => {
      const code = signal === "SIGINT" ? 130 : signal === "SIGHUP" ? 129 : 143;
      try {
        app.exit(code);
      } finally {
        process.exitCode = code;
        const timer = setTimeout(() => process.exit(code), 250);
        timer.unref?.();
      }
    };
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
    process.once("SIGHUP", onSignal);
    void app.readExit().then(() => {
      process.off("SIGINT", onSignal);
      process.off("SIGTERM", onSignal);
      process.off("SIGHUP", onSignal);
    });
  }
  return app;
}

export function normalizeCombo(combo: string): string {
  const rawParts = combo
    .toLowerCase()
    .split("+")
    .map((part) => part.trim());
  // A trailing empty part means the key itself is "+" (e.g. "+", "ctrl++").
  let key: string;
  let modParts: string[];
  if (rawParts.length > 1 && rawParts.at(-1) === "") {
    key = "+";
    modParts = rawParts.slice(0, -1);
  } else {
    key = rawParts.at(-1) ?? "";
    modParts = rawParts.slice(0, -1);
  }
  const mods = new Set(modParts.filter(Boolean));
  if (mods.has("control")) mods.add("ctrl");
  // Terminals report Alt/Option/Cmd through overlapping meta/option flags;
  // canonicalize alt/meta/cmd/option to a single "alt" token so combos like
  // "alt+x", "meta+x" and "cmd+x" all match the same physical binding.
  if (
    mods.has("cmd") ||
    mods.has("command") ||
    mods.has("meta") ||
    mods.has("option") ||
    mods.has("alt")
  ) {
    mods.add("alt");
  }
  mods.delete("cmd");
  mods.delete("command");
  mods.delete("meta");
  mods.delete("option");
  mods.delete("control");
  const ordered = ["ctrl", "alt", "shift"].filter((mod) => mods.has(mod));
  const normalizedKey =
    key === "esc"
      ? "escape"
      : key === "return"
        ? "enter"
        : key === "space"
          ? " "
          : key;
  return [...ordered, normalizedKey].filter((part) => part !== "").join("+");
}

export function eventKey(
  event: Pick<KeyEventLike, "name" | "ctrl" | "meta" | "shift" | "alt">,
): string {
  const alt = event.meta || event.alt || (event as { option?: boolean }).option;
  let name = event.name === "return" ? "enter" : event.name;
  if (name.length === 1) name = name.toLowerCase();
  const shift = event.shift && name.length > 1;
  if (!event.ctrl && !alt && !shift) return name;
  const parts: string[] = [];
  if (event.ctrl) parts.push("ctrl");
  if (alt) parts.push("alt");
  // Shift is only significant for named keys; single characters (including
  // shifted symbols like "+") already encode it in the key name itself.
  if (shift) parts.push("shift");
  parts.push(name);
  return parts.join("+");
}

export function createTestAppInternal(
  backend: OpenTUIBackend,
  options: AppOptions = {},
): InternalApp {
  return createAppInternal(backend, options);
}

export function activeApp(): App | undefined {
  return getCurrentApp();
}
