import type { RendererHost } from "hydro-js/renderer";
import type {
  AnimationsConfig,
  App,
  InteractiveState,
  StyleProps,
  TerminalAnchor,
  TerminalElement,
  TerminalNode,
  TerminalRoot,
  TerminalText,
  Theme,
} from "../types.js";
import type { OpenTUIBackend } from "../backend/opentui/adapter.js";
import type { MotionEngine } from "../motion/engine.js";
import type {
  PropertyAnimation,
  ImplicitAnimationOptions,
} from "../motion/animation.js";
import type { EasingName, SpringConfig } from "../motion/types.js";
import { isSpringConfig } from "../motion/spring.js";
import { resolveStyle, stateStyles } from "../styling/styles.js";
import { registerNodeApp } from "../context.js";
import { runDisposables } from "./lifecycle.js";

const EVENT_PROPS = [
  "onPress",
  "onClick",
  "onInput",
  "onChange",
  "onSubmit",
  "onSelect",
  "onKeyDown",
  "onMouseDown",
  "onMouseUp",
  "onMouseMove",
  "onMouseEnter",
  "onMouseLeave",
  "onMouseOver",
  "onMouseOut",
  "onMouseScroll",
  "onPaste",
  "onFocus",
  "onBlur",
] as const;

const INTERACTION_EVENTS = new Set([
  "onPress",
  "onClick",
  "onKeyDown",
  "onMouseDown",
  "onMouseUp",
  "onMouseEnter",
  "onMouseLeave",
  "onMouseOver",
  "onMouseOut",
]);

export const STYLE_KEYS = new Set([
  "textColor",
  "width",
  "height",
  "minWidth",
  "maxWidth",
  "minHeight",
  "maxHeight",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "flexDirection",
  "flexWrap",
  "alignItems",
  "alignContent",
  "alignSelf",
  "justifyContent",
  "position",
  "overflow",
  "top",
  "right",
  "bottom",
  "left",
  "gap",
  "rowGap",
  "columnGap",
  "padding",
  "paddingX",
  "paddingY",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "margin",
  "marginX",
  "marginY",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "border",
  "borderStyle",
  "borderColor",
  "focusedBorderColor",
  "backgroundColor",
  "color",
  "fg",
  "bg",
  "bold",
  "dim",
  "italic",
  "underline",
  "strikethrough",
  "blink",
  "inverse",
  "hidden",
  "opacity",
  "translateX",
  "translateY",
  "zIndex",
  "visible",
  "title",
  "titleColor",
  "titleAlignment",
  "bottomTitle",
  "bottomTitleAlignment",
  "textAlign",
  "wrapMode",
  "truncate",
  "selectable",
  "focusable",
  "layoutMode",
  "aspectRatio",
  "boxSizing",
  "animationFps",
]);

const NON_BACKEND_PROPS = new Set([
  "animate",
  "transition",
  "enter",
  "exit",
  "hover",
  "focus",
  "pressed",
  "active",
  "ref",
  "key",
  "children",
  "variant",
  "class",
  "className",
  "style",
  "id",
  "group",
  "order",
  "autoFocus",
  "disabled",
]);

interface NodeState {
  node: TerminalNode;
  rawProps: Record<string, unknown>;
  values: Record<string, unknown>;
  styleKeys: Set<string>;
  animations: Map<string, PropertyAnimation>;
  interactive: InteractiveState;
  handlers: Record<string, ((...args: unknown[]) => void) | undefined>;
  lastRef?: unknown;
  wrappersBound: boolean;
  id?: string;
  group?: string;
  order?: number;
  nativeFocusable: boolean;
  inert: boolean;
}

export interface HostRuntime {
  readonly backend: OpenTUIBackend;
  readonly motion: MotionEngine;
  getApp(): App;
  getTheme(): Theme;
  getCapabilities(): { colorMode: "truecolor" | "ansi256" | "ansi" | "none" };
  onFocus(node: TerminalElement): void;
  onBlur(node: TerminalElement): void;
  requestFocus(node: TerminalElement): void;
  onDirectionalNavigation?(direction: "up" | "down" | "left" | "right"): void;
  registerFocusable(
    node: TerminalElement,
    meta: {
      id: string;
      group?: string;
      order: number;
      disabled: () => boolean;
    },
  ): void;
  unregisterFocusable(node: TerminalElement): void;
}

let nodeCounter = 0;

export interface TerminalHost {
  host: RendererHost<
    TerminalRoot,
    TerminalElement,
    TerminalText,
    TerminalAnchor
  >;
  root: TerminalRoot;
  patchProp(
    node: TerminalElement,
    name: string,
    previous: unknown,
    next: unknown,
  ): void;
  setText(node: TerminalText, value: string): void;
  remove(parent: TerminalNode | TerminalRoot, node: TerminalNode): void;
  dispose(node: TerminalNode): void;
  restyleAll(): void;
  disposeAll(): void;
  nodes(): IterableIterator<[TerminalNode, NodeState]>;
  applyDirect(node: TerminalElement, name: string, value: unknown): void;
  restoreVisual(node: TerminalElement, keys: Iterable<string>): void;
  readProps(node: TerminalElement): Record<string, unknown>;
  readValues(node: TerminalElement): Record<string, unknown>;
  computeStyle(node: TerminalElement): StyleProps;
  setTextDirect(node: TerminalText, value: string): void;
  restoreText(node: TerminalText): void;
  getRenderedSize(node: TerminalElement): { width: number; height: number };
  setInert(node: TerminalElement, inert: boolean): void;
  applyPresented(node: TerminalElement, name: string, value: unknown): void;
  resolveProperty(name: string, value: unknown): unknown;
}

export function createTerminalHost(runtime: HostRuntime): TerminalHost {
  const backend = runtime.backend;
  const root: TerminalRoot = { kind: "root", children: [] };
  backend.setRoot?.(root);
  const states = new WeakMap<object, NodeState>();
  const allNodes = new Map<TerminalNode, NodeState>();

  function maybeRegisterNode(node: TerminalNode) {
    try {
      const app = runtime.getApp?.();
      if (app) registerNodeApp(node, app);
    } catch {
      /* app not constructed yet */
    }
  }

  function makeState(node: TerminalNode): NodeState {
    const state: NodeState = {
      node,
      rawProps: {},
      values: {},
      styleKeys: new Set(),
      animations: new Map(),
      interactive: {
        hover: false,
        focused: false,
        pressed: false,
        disabled: false,
      },
      handlers: {},
      wrappersBound: false,
      nativeFocusable: false,
      inert: false,
    };
    states.set(node, state);
    allNodes.set(node, state);
    maybeRegisterNode(node);
    return state;
  }

  function stateOf(node: TerminalNode): NodeState {
    const state = states.get(node);
    if (!state) throw new Error("Unknown hydro-tui node");
    return state;
  }

  function bindWrappers(state: NodeState) {
    if (state.wrappersBound || state.node.kind !== "element") return;
    state.wrappersBound = true;
    const node = state.node;
    const update = () => updateInteractive(state);
    const dispatch = (name: string, ...args: unknown[]) => {
      const handler = state.handlers[name];
      if (state.inert) return;
      if (
        state.interactive.disabled &&
        name !== "onInput" &&
        name !== "onChange"
      )
        return;
      handler?.(...args);
    };
    backend.patch(node, "onMouseDown", undefined, (event: unknown) => {
      state.interactive.pressed = true;
      update();
      dispatch("onMouseDown", event);
    });
    backend.patch(node, "onMouseUp", undefined, (event: unknown) => {
      const wasPressed = state.interactive.pressed;
      state.interactive.pressed = false;
      update();
      dispatch("onMouseUp", event);
      if (
        wasPressed ||
        state.interactive.hover ||
        (event as { x?: number })?.x !== undefined
      ) {
        dispatch("onClick", event);
        dispatch("onPress", event);
      }
    });
    backend.patch(node, "onMouseMove", undefined, (event: unknown) =>
      dispatch("onMouseMove", event),
    );
    backend.patch(node, "onMouseOver", undefined, (event: unknown) => {
      state.interactive.hover = true;
      update();
      dispatch("onMouseOver", event);
      dispatch("onMouseEnter", event);
    });
    backend.patch(node, "onMouseOut", undefined, (event: unknown) => {
      state.interactive.hover = false;
      update();
      dispatch("onMouseOut", event);
      dispatch("onMouseLeave", event);
    });
    backend.patch(node, "onMouseScroll", undefined, (event: unknown) =>
      dispatch("onMouseScroll", event),
    );
    backend.patch(node, "onPaste", undefined, (event: unknown) =>
      dispatch("onPaste", event),
    );
    backend.patch(node, "onKeyDown", undefined, (event: unknown) => {
      dispatch("onKeyDown", event);
      const key = event as {
        name?: string;
        defaultPrevented?: boolean;
        composing?: boolean;
      };
      const composing = key.composing === true;
      if (
        !composing &&
        (key.name === "return" ||
          key.name === "enter" ||
          key.name === "space" ||
          key.name === " ") &&
        !key.defaultPrevented
      ) {
        // Buttons and other pressable elements activate from the keyboard.
        dispatch("onPress", event);
        dispatch("onClick", event);
      }
      // Unhandled arrow keys move focus spatially; widgets that consume
      // arrows (Select/Tabs/Slider/...) call preventDefault() above.
      if (
        !composing &&
        !key.defaultPrevented &&
        (key.name === "up" ||
          key.name === "down" ||
          key.name === "left" ||
          key.name === "right")
      ) {
        runtime.onDirectionalNavigation?.(
          key.name as "up" | "down" | "left" | "right",
        );
      }
    });
    backend.patch(node, "onInput", undefined, (value: unknown) =>
      dispatch("onInput", value),
    );
    backend.patch(node, "onChange", undefined, (value: unknown) =>
      dispatch("onChange", value),
    );
    backend.patch(node, "onSubmit", undefined, (value: unknown) =>
      dispatch("onSubmit", value),
    );
    backend.patch(node, "onSelect", undefined, (value: unknown) =>
      dispatch("onSelect", value),
    );
    backend.patch(node, "onFocus", undefined, () => {
      state.interactive.focused = true;
      update();
      dispatch("onFocus");
      runtime.onFocus(node);
    });
    backend.patch(node, "onBlur", undefined, () => {
      state.interactive.focused = false;
      update();
      dispatch("onBlur");
      runtime.onBlur(node);
    });
  }

  function updateInteractive(state: NodeState) {
    if (state.node.kind !== "element") return;
    refreshStyles(state);
  }

  function resolveBase(propName: string, raw: unknown): unknown {
    const resolved = resolveStyle(
      { [propName]: raw } as StyleProps,
      runtime.getTheme(),
      runtime.getCapabilities(),
    );
    return resolved[propName];
  }

  function applyResolved(state: NodeState, name: string, value: unknown) {
    if (state.node.kind !== "element") return;
    backend.patch(state.node, name, state.values[name], value);
    state.values[name] = value;
  }

  function desiredStyle(state: NodeState): StyleProps {
    const raw = state.rawProps as StyleProps;
    const resolved = resolveStyle(
      raw,
      runtime.getTheme(),
      runtime.getCapabilities(),
    );
    return stateStyles(resolved, state.interactive);
  }

  function refreshStyles(state: NodeState, animate = true) {
    if (state.node.kind !== "element") return;
    const style = desiredStyle(state);
    const desiredKeys = new Set(
      Object.keys(style).filter((key) => STYLE_KEYS.has(key)),
    );
    const all = new Set([...desiredKeys, ...state.styleKeys]);
    for (const key of all) {
      const value = desiredKeys.has(key) ? style[key] : undefined;
      if (!desiredKeys.has(key)) {
        state.styleKeys.delete(key);
        state.animations.get(key)?.cancel();
        state.animations.delete(key);
        if (value !== state.values[key]) applyResolved(state, key, value);
        continue;
      }
      if (value === state.values[key]) continue;
      if (!state.styleKeys.has(key)) {
        state.styleKeys.add(key);
        applyResolved(state, key, value);
      } else if (animate) {
        animateOrApply(state, key, value);
      } else {
        applyResolved(state, key, value);
      }
    }
  }

  function implicitOptions(
    config: unknown,
  ): ImplicitAnimationOptions | undefined {
    if (config === false || config === undefined || config === null)
      return undefined;
    if (config === true) return {};
    if (typeof config === "string") return { easing: config as EasingName };
    if (typeof config === "object") {
      if (isSpringConfig(config)) return { spring: config as SpringConfig };
      const value = config as Record<string, unknown>;
      if ("stiffness" in value || "damping" in value || "mass" in value)
        return { spring: { kind: "spring", ...value } as SpringConfig };
      return {
        duration:
          typeof value.duration === "number" ? value.duration : undefined,
        delay: typeof value.delay === "number" ? value.delay : undefined,
        easing: value.easing as ImplicitAnimationOptions["easing"],
      };
    }
    return undefined;
  }

  function animateOrApply(state: NodeState, key: string, value: unknown) {
    const config = (state.rawProps.animate as AnimationsConfig | undefined)?.[
      key
    ];
    const opts = implicitOptions(config);
    const node = state.node;
    if (!opts || node.kind !== "element") {
      applyResolved(state, key, value);
      return;
    }
    if (state.animations.has(key)) {
      const existing = state.animations.get(key)!;
      if (!existing.done) {
        existing.retarget(value);
        return;
      }
      state.animations.delete(key);
    }
    const from = state.values[key];
    // Non-numeric, non-color values jump rather than pointlessly tweening.
    const canAnimate =
      (typeof from === "number" && typeof value === "number") ||
      (typeof from === "string" &&
        typeof value === "string" &&
        /^#|^rgb|^[a-z]+$/i.test(from) &&
        /^#|^rgb|^[a-z]+$/i.test(value));
    if (!canAnimate) {
      applyResolved(state, key, value);
      return;
    }
    const animation = runtime.motion.animateProperty(
      from,
      value,
      (presented) => {
        applyResolved(state, key, presented);
      },
      opts,
    );
    if (animation.done) return;
    state.animations.set(key, animation);
    void animation.finished.then(() => {
      if (state.animations.get(key) === animation) state.animations.delete(key);
    });
  }

  function patchStyleObject(
    state: NodeState,
    next: unknown,
    previousStyle: Record<string, unknown>,
  ) {
    const node = state.node as TerminalElement;
    if (!next || typeof next !== "object") {
      for (const key of Object.keys(previousStyle))
        patchProp(node, key, previousStyle[key], undefined);
      delete state.rawProps.style;
      return;
    }
    const style = next as Record<string, unknown>;
    for (const key of Object.keys(previousStyle)) {
      if (!(key in style)) patchProp(node, key, previousStyle[key], undefined);
    }
    for (const [key, value] of Object.entries(style)) {
      patchProp(node, key, previousStyle[key], value);
    }
    state.rawProps.style = next;
  }

  function registerFocus(state: NodeState, node: TerminalElement) {
    bindWrappers(state);
    runtime.registerFocusable(node, {
      id:
        state.id ??
        `node-${((node as TerminalElement & { uid?: number }).uid ??= ++nodeCounter)}`,
      group: state.group,
      order: state.order ?? 0,
      disabled: () => {
        if (state.interactive.disabled || state.inert) return true;
        // Focusables inside a `visible: false` subtree (hidden modal,
        // inactive screen, closed palette, ...) are not focusable: they
        // must not enter Tab order or receive autoFocus.
        let current: TerminalNode | null | undefined = state.node;
        while (current) {
          if (states.get(current)?.values.visible === false) return true;
          current = current.parent;
        }
        return false;
      },
    });
  }

  function patchProp(
    node: TerminalElement,
    name: string,
    previous: unknown,
    next: unknown,
  ) {
    const state = stateOf(node);
    if (name === "style") {
      const previousStyle = (state.rawProps.style ?? {}) as Record<
        string,
        unknown
      >;
      patchStyleObject(state, next, previousStyle);
      return;
    }
    if (next === undefined) delete state.rawProps[name];
    else state.rawProps[name] = next;

    if (name === "animate") {
      const prevAnimate = (previous ?? {}) as AnimationsConfig;
      const nextAnimate = (next ?? {}) as AnimationsConfig;
      if (nextAnimate === null || next === undefined || next === false) {
        for (const animation of state.animations.values()) animation.finish();
        state.animations.clear();
        return;
      }
      for (const key of new Set([
        ...Object.keys(prevAnimate),
        ...Object.keys(nextAnimate),
      ])) {
        const existing = state.animations.get(key);
        if (!existing) continue;
        const opts = implicitOptions(nextAnimate[key]);
        if (!opts) {
          existing.finish();
          state.animations.delete(key);
        }
      }
      return;
    }
    if (
      name === "hover" ||
      name === "focus" ||
      name === "pressed" ||
      name === "active"
    ) {
      refreshStyles(state);
      return;
    }
    if (name === "disabled") {
      state.interactive.disabled =
        next === true || (typeof next === "object" && next !== null);
      backend.patch(node, "disabled", previous, state.interactive.disabled);
      refreshStyles(state);
      return;
    }
    if (name === "ref") {
      const last = state.lastRef;
      if (last && last !== next) {
        if (typeof last === "function")
          (last as (n: TerminalElement | null) => void)(null);
        else if (typeof last === "object")
          (last as { current: TerminalElement | null }).current = null;
      }
      state.lastRef = next;
      if (typeof next === "function") next(node);
      else if (next && typeof next === "object")
        (next as { current: TerminalElement | null }).current = node;
      return;
    }
    if ((EVENT_PROPS as readonly string[]).includes(name)) {
      state.handlers[name] =
        typeof next === "function"
          ? (next as (...args: unknown[]) => void)
          : undefined;
      if (typeof next === "function" && INTERACTION_EVENTS.has(name)) {
        registerFocus(state, node);
        if (
          state.values.focusable !== true &&
          state.rawProps.focusable !== false
        ) {
          state.rawProps.focusable = true;
          state.styleKeys.add("focusable");
          applyResolved(state, "focusable", true);
        }
      }
      bindWrappers(state);
      return;
    }
    if (
      name === "focusable" ||
      name === "id" ||
      name === "group" ||
      name === "order" ||
      name === "autoFocus"
    ) {
      if (name === "id") state.id = next == null ? undefined : String(next);
      if (name === "group")
        state.group = next == null ? undefined : String(next);
      if (name === "order")
        state.order = typeof next === "number" ? next : undefined;
      if (name === "focusable") {
        state.values.focusable = next;
        backend.patch(node, "focusable", previous, next);
      }
      if (
        state.nativeFocusable ||
        next === true ||
        state.handlers.onPress ||
        state.handlers.onClick ||
        state.handlers.onKeyDown ||
        (name === "id" && state.id !== undefined)
      ) {
        if (
          name === "id" ||
          name === "group" ||
          name === "order" ||
          name === "focusable" ||
          state.nativeFocusable
        ) {
          if (
            state.nativeFocusable ||
            state.id !== undefined ||
            next === true ||
            state.handlers.onPress ||
            state.handlers.onClick
          ) {
            registerFocus(state, node);
          }
        }
      }
      if (name === "autoFocus" && next === true) {
        queueMicrotask(() => runtime.requestFocus(node));
      }
      return;
    }
    if (
      name === "enter" ||
      name === "exit" ||
      name === "transition" ||
      name === "variant"
    ) {
      if (name === "variant") refreshStyles(state);
      return;
    }
    if (
      name === "children" ||
      name === "key" ||
      name === "class" ||
      name === "className"
    )
      return;
    if (STYLE_KEYS.has(name)) {
      const resolved = desiredStyle(state)[name];
      if (!state.styleKeys.has(name)) {
        state.styleKeys.add(name);
        state.values[name] = resolved;
        backend.patch(node, name, undefined, resolved);
      } else if (next === undefined) {
        refreshStyles(state);
      } else {
        animateOrApply(state, name, resolved);
      }
      return;
    }
    if (NON_BACKEND_PROPS.has(name)) return;
    backend.patch(node, name, state.values[name], next);
    state.values[name] = next;
  }

  const host: RendererHost<
    TerminalRoot,
    TerminalElement,
    TerminalText,
    TerminalAnchor
  > = {
    createElement(tag) {
      const node: TerminalElement = {
        kind: "element",
        tag,
        parent: null,
        children: [],
        props: {},
      };
      const state = makeState(node);
      backend.createElement(node, tag);
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        tag === "tabs" ||
        tag === "slider" ||
        tag === "scrollbox"
      ) {
        state.nativeFocusable = true;
        registerFocus(state, node);
      }
      return node;
    },
    createText(value) {
      const node: TerminalText = {
        kind: "text",
        parent: null,
        children: [],
        props: {},
        value,
      };
      makeState(node);
      backend.createText(node);
      return node;
    },
    createAnchor() {
      const node: TerminalAnchor = {
        kind: "anchor",
        parent: null,
        children: [],
        props: {},
      };
      makeState(node);
      backend.createAnchor(node);
      return node;
    },
    insert(parent, node, before) {
      backend.insert(parent, node, before);
      node.parent = parent as TerminalNode | null;
      const container = parent as TerminalNode | TerminalRoot;
      const children = container.children;
      if (children) {
        const existing = children.indexOf(node);
        if (existing >= 0) children.splice(existing, 1);
        if (before && before.parent === (parent as TerminalNode)) {
          const index = children.indexOf(before);
          if (index >= 0) children.splice(index, 0, node);
          else children.push(node);
        } else {
          children.push(node);
        }
      }
    },
    remove(parent, node) {
      backend.remove(parent, node);
      node.parent = null;
      const children = (parent as TerminalNode | TerminalRoot).children;
      if (children) {
        const index = children.indexOf(node);
        if (index >= 0) children.splice(index, 1);
      }
    },
    setText(node, value) {
      node.value = value;
      backend.setText(node, value);
    },
    patchProp,
    disposeNode(node) {
      const state = states.get(node);
      if (state) {
        for (const animation of state.animations.values()) animation.cancel();
        state.animations.clear();
      }
      if (node.kind === "element") {
        runtime.unregisterFocusable(node);
        const ref = state?.lastRef;
        if (typeof ref === "function")
          (ref as (n: TerminalElement | null) => void)(null);
        else if (ref && typeof ref === "object")
          (ref as { current: TerminalElement | null }).current = null;
      }
      runDisposables(node);
      backend.dispose(node);
      allNodes.delete(node);
      states.delete(node);
    },
  };

  function restyleAll() {
    for (const state of allNodes.values()) {
      if (state.node.kind !== "element") continue;
      const style = desiredStyle(state);
      for (const [key, animation] of state.animations) {
        if (style[key] === state.values[key]) continue;
        animation.cancel();
        state.animations.delete(key);
      }
      refreshStyles(state, false);
    }
  }

  function disposeAll() {
    for (const state of [...allNodes.values()]) {
      for (const animation of state.animations.values()) animation.cancel();
      state.animations.clear();
    }
  }

  function applyDirect(node: TerminalElement, name: string, value: unknown) {
    stateOf(node);
    backend.patch(node, name, undefined, value);
  }

  function restoreVisual(node: TerminalElement, keys: Iterable<string>) {
    const state = stateOf(node);
    const style = desiredStyle(state);
    for (const key of keys) {
      const value =
        state.rawProps[key] !== undefined || STYLE_KEYS.has(key)
          ? style[key]
          : state.values[key];
      backend.patch(node, key, undefined, value);
      if (STYLE_KEYS.has(key) && state.rawProps[key] !== undefined)
        state.values[key] = value;
    }
  }

  function setTextDirect(node: TerminalText, value: string) {
    // Reactive blocks can replace text captured by a running transition.
    if (states.has(node)) backend.setText(node, value);
  }

  return {
    host,
    root,
    patchProp,
    setText: host.setText!,
    remove: host.remove,
    dispose: (node) => host.disposeNode?.(node),
    restyleAll,
    disposeAll,
    nodes: () => allNodes.entries(),
    applyDirect,
    restoreVisual,
    readProps: (node) => ({ ...stateOf(node).rawProps }),
    readValues: (node) => ({ ...stateOf(node).values }),
    computeStyle: (node) => desiredStyle(stateOf(node)),
    setTextDirect,
    restoreText(node) {
      setTextDirect(node, node.value);
    },
    getRenderedSize(node) {
      const renderable = backend.getRenderable(node) as unknown as
        | {
            width?: unknown;
            height?: unknown;
            _width?: unknown;
            _height?: unknown;
          }
        | undefined;
      const width = Number(renderable?.width ?? renderable?._width ?? 0) || 0;
      const height =
        Number(renderable?.height ?? renderable?._height ?? 0) || 0;
      return { width: width > 0 ? width : 10, height: height > 0 ? height : 1 };
    },
    setInert(node, inert) {
      const visit = (current: TerminalNode) => {
        const state = states.get(current);
        if (state) state.inert = inert;
        for (const child of current.children) visit(child);
      };
      visit(node);
    },
    applyPresented(node, name, value) {
      const state = stateOf(node);
      const previous = state.values[name];
      backend.patch(node, name, previous, value);
      state.values[name] = value;
    },
    resolveProperty(name, value) {
      return resolveBase(name, value);
    },
  };
}

export function stateOfNode(
  host: TerminalHost,
  node: TerminalElement,
): { rawProps: Record<string, unknown> } {
  return { rawProps: host.readProps(node) };
}
