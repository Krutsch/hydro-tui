import { reactive, getValue } from "hydro-js/renderer";
import { observe, reactiveSymbol, watchEffect } from "hydro-js/reactivity";
import type {
  Child,
  Component,
  LooseProps,
  ReadableSignal,
  TerminalElement,
  TerminalNode,
} from "../types.js";
import type { TransitionEffect } from "./types.js";
import type { InternalApp } from "../app.js";
import {
  createTransitionPlayback,
  type TransitionPlayback,
} from "./transitions.js";
import { requireApp } from "../context.js";
import { registerDisposable } from "../renderer/lifecycle.js";
import { getHostForApp } from "../context.js";

export type PresenceSource =
  ReadableSignal<unknown> | (() => unknown) | boolean;

export interface PresenceOptions {
  enter?: TransitionEffect;
  exit?: TransitionEffect;
}

function isHydroSignal(value: unknown): value is ReadableSignal<unknown> {
  return typeof value === "function" && reactiveSymbol in value;
}

function readSource(source: PresenceSource): boolean {
  if (typeof source === "boolean") return source;
  if (isHydroSignal(source)) return Boolean(getValue(source));
  if (typeof source === "function") return Boolean((source as () => unknown)());
  return Boolean(source);
}

function subscribeSource(
  source: PresenceSource,
  listener: () => void,
): () => void {
  if (isHydroSignal(source)) {
    try {
      const stop = observe(source as Parameters<typeof observe>[0], listener);
      return typeof stop === "function" ? stop : () => {};
    } catch {
      return () => {};
    }
  }
  if (typeof source === "function") {
    // A getter source: re-evaluate whenever any signal it reads changes.
    // watchEffect cannot be unsubscribed, so guard with a stopped flag.
    let stopped = false;
    let last = Boolean((source as () => unknown)());
    try {
      watchEffect(() => {
        if (stopped) return;
        const next = Boolean((source as () => unknown)());
        if (next !== last) {
          last = next;
          listener();
        }
      });
    } catch {
      return () => {};
    }
    return () => {
      stopped = true;
    };
  }
  return () => {};
}

function findElement(value: unknown): TerminalElement | undefined {
  if (!value) return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findElement(item);
      if (found) return found;
    }
    return undefined;
  }
  if (typeof value === "object" && (value as TerminalNode).kind === "element")
    return value as TerminalElement;
  return undefined;
}

function containsNode(
  root: TerminalElement,
  node: TerminalNode | null | undefined,
): boolean {
  let current: TerminalNode | null | undefined = node;
  while (current) {
    if (current === root) return true;
    current = current.parent;
  }
  return false;
}

/**
 * Mounts a subtree while `when` is truthy and plays enter/exit transitions.
 * The subtree factory runs inside the mounted branch, so Hydro disposes it
 * synchronously once the exit transition completes.
 */
export function presence(
  when: PresenceSource,
  options: PresenceOptions | TransitionEffect,
  factory: () => Child,
): Child {
  const app = requireApp();
  const enterEffect = "name" in options ? options : options.enter;
  const exitEffect = "name" in options ? options : options.exit;
  if (typeof when === "boolean") return when ? factory() : null;

  const host = getHostForApp(app);
  const focusManager = (app as InternalApp).focusManager as unknown as
    | {
        currentEntry?(): { node: TerminalElement; id?: string } | undefined;
      }
    | undefined;

  let shown = readSource(when);
  let mounted = shown;
  const mountedSignal = reactive(mounted);
  let playback: TransitionPlayback | undefined;
  let target: TerminalElement | undefined;
  let savedFocusId: string | undefined;
  let disposed = false;
  let generation = 0;

  const anchor = app.h("$anchor") as TerminalElement;
  let stopSubscription = () => {};
  if (anchor && typeof anchor === "object") {
    registerDisposable(anchor, () => {
      disposed = true;
      stopSubscription();
      generation++;
      playback?.cancel();
      playback = undefined;
      target = undefined;
    });
  }

  function releaseFocusIfInside() {
    const entry = focusManager?.currentEntry?.();
    if (!entry || !target) return;
    if (containsNode(target, entry.node)) {
      savedFocusId = entry.id;
      app.focus.clear();
    }
  }

  function restoreFocusIfNeeded() {
    if (!savedFocusId || disposed) return;
    const id = savedFocusId;
    savedFocusId = undefined;
    if (!app.focus.current()) app.focus.set(id);
  }

  function completeHide() {
    if (!mounted) return;
    mounted = false;
    target = undefined;
    mountedSignal(false);
  }

  function trackFinish(active: TransitionPlayback) {
    const token = ++generation;
    void active.finished.then(() => {
      if (disposed || token !== generation || playback !== active) return;
      playback = undefined;
      if (!shown) {
        completeHide();
      } else {
        if (target) host?.setInert(target, false);
        restoreFocusIfNeeded();
      }
    });
  }

  function activate(element: TerminalElement) {
    host?.setInert(element, false);
    if (shown) {
      playback?.cancel();
      playback = undefined;
    }
  }

  function startEnter(element: TerminalElement) {
    activate(element);
    if (!enterEffect) return;
    if (playback && !playback.done) {
      if (playback.direction === "enter") return;
      playback.reverse();
      trackFinish(playback);
      return;
    }
    playback = createTransitionPlayback(element, enterEffect, "enter");
    trackFinish(playback);
    void playback.play();
  }

  function hide() {
    if (!mounted) return;
    releaseFocusIfInside();
    if (target) host?.setInert(target, true);
    if (!target) {
      completeHide();
      return;
    }
    if (!exitEffect) {
      playback?.cancel();
      playback = undefined;
      completeHide();
      return;
    }
    if (playback && !playback.done) {
      if (playback.direction === "enter") {
        playback.reverse();
        trackFinish(playback);
      }
      return;
    }
    playback = createTransitionPlayback(target, exitEffect, "exit");
    trackFinish(playback);
    void playback.play();
  }

  function show() {
    if (!mounted) {
      mounted = true;
      mountedSignal(true);
      return;
    }
    if (!target) return;
    host?.setInert(target, false);
    if (playback && !playback.done) {
      if (playback.direction === "exit") {
        playback.reverse();
        trackFinish(playback);
      }
      return;
    }
    playback = undefined;
    startEnter(target);
  }

  stopSubscription = subscribeSource(when, () => {
    if (disposed) return;
    const next = readSource(when);
    if (next === shown) return;
    shown = next;
    if (shown) show();
    else hide();
  });

  return [
    anchor,
    app.block(mountedSignal, (isMounted) => {
      if (!isMounted) {
        target = undefined;
        return null;
      }
      const child = factory();
      const element = findElement(child);
      if (!element) return child;
      target = element;
      if (shown) {
        startEnter(element);
      } else {
        mounted = false;
        target = undefined;
        queueMicrotask(() => {
          if (!disposed) mountedSignal(false);
        });
        return null;
      }
      return child;
    }),
  ] as unknown as Child;
}

/**
 * Visibility controller for subtrees that are built once (e.g. JSX children
 * passed as props). Unlike presence(), the subtree stays mounted and its
 * visibility is toggled after the exit transition completes, because Hydro
 * nodes created in one build cannot be re-emitted by a later build.
 */
export interface PresenceVisibilityOptions extends PresenceOptions {
  onShow?: () => void;
  onHide?: () => void;
}

export function presenceVisibility(
  source: PresenceSource,
  options: PresenceVisibilityOptions = {},
): {
  visible: ReadableSignal<boolean>;
  ref: (node: TerminalElement | null) => void;
} {
  requireApp();
  const shown = reactive(readSource(source));
  let playback: TransitionPlayback | undefined;
  let target: TerminalElement | undefined;
  let stopped = false;
  let generation = 0;

  const play = (
    effect: TransitionEffect | undefined,
    direction: "enter" | "exit",
  ) => {
    if (!effect || !target || stopped) return;
    playback?.cancel();
    playback = createTransitionPlayback(target, effect, direction);
    const token = ++generation;
    const finished = playback.play();
    if (direction === "exit") {
      void finished.then(() => {
        if (!stopped && token === generation && !readSource(source))
          shown(false);
      });
    }
  };

  const stopSubscription = subscribeSource(source, () => {
    if (stopped) return;
    if (readSource(source)) {
      shown(true);
      options.onShow?.();
      play(options.enter, "enter");
    } else {
      options.onHide?.();
      if (options.exit && target) {
        play(options.exit, "exit");
      } else {
        shown(false);
      }
    }
  });

  const ref = (node: TerminalElement | null) => {
    if (!node) {
      stopped = true;
      generation++;
      options.onHide?.();
      stopSubscription();
      playback?.cancel();
      playback = undefined;
      target = undefined;
      return;
    }
    target = node;
    registerDisposable(node, () => {
      stopped = true;
      generation++;
      options.onHide?.();
      stopSubscription();
      playback?.cancel();
      playback = undefined;
    });
    if (getValue(shown)) {
      options.onShow?.();
      play(options.enter, "enter");
    }
  };

  return { visible: shown as ReadableSignal<boolean>, ref };
}

export interface PresenceProps extends LooseProps, PresenceOptions {
  when: PresenceSource;
  children?: Child | (() => Child);
}

/** JSX component wrapper around presence(). Pass a factory child for mount/unmount transitions. */
export const Presence: Component<PresenceProps> = (props) => {
  const factory =
    typeof props.children === "function"
      ? (props.children as () => Child)
      : () => props.children as Child;
  return presence(
    props.when,
    { enter: props.enter, exit: props.exit },
    factory,
  );
};
