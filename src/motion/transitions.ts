import type { TransitionEffect } from "./types.js";
import type { TerminalElement, TerminalNode, TerminalText } from "../types.js";
import type { Animation } from "./animation.js";
import { getEngineForNode, getHostForNode } from "./runtime.js";
import { mixColor, parseColor } from "./interpolate.js";

export interface TransitionOptions {
  duration?: number;
  delay?: number;
  easing?: TransitionEffect["easing"];
  reducedMotion?: boolean;
}

export interface SlideOptions extends TransitionOptions {
  from?: "left" | "right" | "top" | "bottom";
  distance?: number;
}

export interface ExpandOptions extends TransitionOptions {
  axis?: "horizontal" | "vertical";
  distance?: number;
}

export interface TextTransitionOptions extends TransitionOptions {
  seed?: number;
  chars?: string;
  color?: string;
}

export function fade(options: TransitionOptions = {}): TransitionEffect {
  return { name: "fade", duration: 150, easing: "easeOutCubic", ...options };
}

export function slide(options: SlideOptions = {}): TransitionEffect {
  return {
    name: "slide",
    duration: 220,
    easing: "easeOutCubic",
    from: "left",
    ...options,
  };
}

export function move(options: SlideOptions = {}): TransitionEffect {
  return {
    name: "move",
    duration: 180,
    easing: "easeOutCubic",
    from: "left",
    ...options,
  };
}

export function expand(options: ExpandOptions = {}): TransitionEffect {
  return {
    name: "expand",
    duration: 200,
    easing: "easeOutCubic",
    axis: "vertical",
    ...options,
  };
}

export function collapse(options: ExpandOptions = {}): TransitionEffect {
  return {
    name: "collapse",
    duration: 150,
    easing: "easeInCubic",
    axis: "vertical",
    ...options,
  };
}

export function wipe(options: SlideOptions = {}): TransitionEffect {
  return {
    name: "wipe",
    duration: 220,
    easing: "easeOutCubic",
    from: "left",
    ...options,
  };
}

export function dissolve(
  options: TextTransitionOptions = {},
): TransitionEffect {
  return { name: "dissolve", duration: 300, easing: "linear", ...options };
}

export function typewriter(
  options: TextTransitionOptions = {},
): TransitionEffect {
  return { name: "typewriter", duration: 400, easing: "linear", ...options };
}

export function scramble(
  options: TextTransitionOptions = {},
): TransitionEffect {
  return { name: "scramble", duration: 500, easing: "linear", ...options };
}

export function sweep(
  options: TransitionOptions & { color?: string } = {},
): TransitionEffect {
  return {
    name: "sweep",
    duration: 300,
    easing: "easeInOutCubic",
    color: "#ffffff",
    ...options,
  };
}

export function glitch(
  options: TransitionOptions & { distance?: number; seed?: number } = {},
): TransitionEffect {
  return {
    name: "glitch",
    duration: 300,
    easing: "linear",
    distance: 2,
    seed: 1,
    ...options,
  };
}

export function crossfade(options: TransitionOptions = {}): TransitionEffect {
  return {
    name: "crossfade",
    duration: 180,
    easing: "easeInOutCubic",
    ...options,
  };
}

export function custom(
  apply: (progress: number, node: unknown) => void,
  options: TransitionOptions = {},
): TransitionEffect {
  return { name: "custom", duration: 200, easing: "linear", apply, ...options };
}

export interface TransitionPlayback {
  readonly effect: TransitionEffect;
  readonly direction: "enter" | "exit";
  readonly duration: number;
  readonly delay: number;
  readonly done: boolean;
  readonly finished: Promise<void>;
  play(): Promise<void>;
  reverse(): this;
  finish(): this;
  cancel(): this;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

function graphemes(value: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, {
      granularity: "grapheme",
    });
    return Array.from(segmenter.segment(value), (part) => part.segment);
  }
  return Array.from(value);
}

function collectTextNodes(node: TerminalNode): TerminalText[] {
  const result: TerminalText[] = [];
  const walk = (current: TerminalNode) => {
    if (current.kind === "text") result.push(current);
    for (const child of current.children ?? []) walk(child);
  };
  walk(node);
  return result;
}

function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function createTransitionPlayback(
  node: TerminalElement,
  effect: TransitionEffect,
  direction: "enter" | "exit" = "enter",
  options: {
    delay?: number;
    duration?: number;
    reducedMotion?: boolean;
    autoPlay?: boolean;
  } = {},
): TransitionPlayback {
  const host = getHostForNode(node);
  const engine = getEngineForNode(node);
  const raw = host?.readProps(node) ?? {};
  const values = host?.readValues(node) ?? {};
  const baseOpacity = numberOr(values.opacity, 1);
  const baseX = numberOr(values.translateX, 0);
  const baseY = numberOr(values.translateY, 0);
  const size = host?.getRenderedSize(node) ?? { width: 10, height: 1 };
  const baseWidth = typeof raw.width === "number" ? raw.width : size.width;
  const baseHeight = typeof raw.height === "number" ? raw.height : size.height;
  const modified = new Set<string>();
  const textNodes =
    effect.name === "typewriter" ||
    effect.name === "scramble" ||
    effect.name === "dissolve"
      ? collectTextNodes(node)
      : [];
  const originalTexts = textNodes.map((textNode) => textNode.value);
  const fullDuration = Math.max(0, options.duration ?? effect.duration ?? 200);
  const delay = Math.max(0, options.delay ?? effect.delay ?? 0);
  const reduced =
    options.reducedMotion === true ||
    effect.reducedMotion === true ||
    engine.reducedMotion;

  const direct = (key: string, value: unknown) => {
    modified.add(key);
    host?.applyDirect(node, key, value);
  };

  const restore = () => {
    if (host && modified.size > 0) host.restoreVisual(node, modified);
    for (const textNode of textNodes) host?.restoreText(textNode);
    modified.clear();
  };

  let currentProgress = 0;

  const applyVisual = (progress: number) => {
    currentProgress = progress;
    const p = clamp01(progress);
    const easedP = p;
    const reveal = (index: number, total: number) =>
      index < Math.floor(easedP * total + 0.0001);
    switch (effect.name) {
      case "fade":
      case "crossfade":
        direct("opacity", baseOpacity * p);
        break;
      case "slide":
      case "move": {
        const from = effect.from ?? (effect.name === "move" ? "left" : "left");
        const isHorizontal = from === "left" || from === "right";
        const fallback =
          effect.name === "slide"
            ? isHorizontal
              ? Math.max(1, baseWidth)
              : Math.max(1, baseHeight)
            : 10;
        const distance = effect.distance ?? fallback;
        const hidden = 1 - p;
        if (isHorizontal) {
          direct(
            "translateX",
            baseX + (from === "left" ? -distance : distance) * hidden,
          );
          direct("translateY", baseY);
        } else {
          direct("translateX", baseX);
          direct(
            "translateY",
            baseY + (from === "top" ? -distance : distance) * hidden,
          );
        }
        break;
      }
      case "expand":
      case "collapse": {
        const axis = effect.axis ?? "vertical";
        if (axis === "horizontal") {
          const target = effect.distance ?? Math.max(1, baseWidth);
          direct("overflow", "hidden");
          direct("width", Math.max(0, target * p));
        } else {
          const target = effect.distance ?? Math.max(1, baseHeight);
          direct("overflow", "hidden");
          direct("height", Math.max(0, target * p));
        }
        break;
      }
      case "wipe": {
        const from = effect.from ?? "left";
        const horizontal = from === "left" || from === "right";
        const target = horizontal
          ? (effect.distance ?? Math.max(1, baseWidth))
          : (effect.distance ?? Math.max(1, baseHeight));
        direct("overflow", "hidden");
        if (horizontal) {
          direct("width", Math.max(0, target * p));
          if (from === "right") direct("translateX", baseX + target * (1 - p));
        } else {
          direct("height", Math.max(0, target * p));
          if (from === "bottom") direct("translateY", baseY + target * (1 - p));
        }
        break;
      }
      case "dissolve": {
        const seed = effect.seed ?? 7;
        if (textNodes.length > 0) {
          const pieces = textNodes.map((_, i) =>
            graphemes(originalTexts[i] ?? ""),
          );
          const flat: { node: number; char: string; order: number }[] = [];
          pieces.forEach((chars, nodeIndex) =>
            chars.forEach((ch) =>
              flat.push({
                node: nodeIndex,
                char: ch,
                order: hash(seed + flat.length * 97),
              }),
            ),
          );
          const threshold = p;
          const buckets: string[][] = pieces.map((chars) =>
            chars.map(() => ""),
          );
          flat.forEach((item, index) => {
            const visible = p >= 1 || item.order <= threshold;
            buckets[item.node]![index] = visible ? item.char : " ";
          });
          // Rebuild per node in original order (buckets indexed by flat index need node-local positions).
          const nodeChars: string[][] = pieces.map((chars) =>
            chars.map(() => " "),
          );
          let global = 0;
          pieces.forEach((chars, nodeIndex) => {
            chars.forEach((_, charIndex) => {
              const item = flat[global++]!;
              nodeChars[nodeIndex]![charIndex] =
                p >= 1 || item.order <= threshold ? item.char : " ";
            });
          });
          textNodes.forEach((textNode, i) =>
            host?.setTextDirect(textNode, nodeChars[i]!.join("")),
          );
        } else {
          direct(
            "opacity",
            p >= 1 ? baseOpacity : baseOpacity * (Math.round(p * 8) / 8),
          );
        }
        break;
      }
      case "typewriter": {
        if (textNodes.length > 0) {
          const pieces = textNodes.map((_, i) =>
            graphemes(originalTexts[i] ?? ""),
          );
          const total = pieces.reduce((n, chars) => n + chars.length, 0);
          let budget = p >= 1 ? total : Math.floor(p * total + 0.0001);
          textNodes.forEach((textNode, i) => {
            const chars = pieces[i]!;
            const take = Math.min(chars.length, Math.max(0, budget));
            budget -= take;
            host?.setTextDirect(textNode, chars.slice(0, take).join(""));
          });
        } else {
          direct(
            "opacity",
            p >= 1 ? baseOpacity : (baseOpacity * Math.ceil(p * 6)) / 6,
          );
        }
        break;
      }
      case "scramble": {
        const charset =
          effect.chars ?? "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
        const seed = effect.seed ?? 3;
        if (textNodes.length > 0) {
          const pieces = textNodes.map((_, i) =>
            graphemes(originalTexts[i] ?? ""),
          );
          const total = pieces.reduce((n, chars) => n + chars.length, 0);
          const revealCount = p >= 1 ? total : Math.floor(p * total);
          const frame = Math.floor(p * 24) + seed;
          let index = 0;
          textNodes.forEach((textNode, i) => {
            let out = "";
            for (const ch of pieces[i]!) {
              if (index < revealCount || p >= 1) out += ch;
              else {
                const pick = Math.floor(
                  hash(seed * 131 + index * 17 + frame * 7) * charset.length,
                );
                out += charset[pick % charset.length] ?? ch;
              }
              index++;
            }
            host?.setTextDirect(textNode, out);
          });
        } else {
          direct(
            "opacity",
            p >= 1 ? baseOpacity : (baseOpacity * Math.ceil(p * 6)) / 6,
          );
        }
        break;
      }
      case "sweep": {
        const highlight = effect.color ?? "#ffffff";
        const pulse = p >= 1 || p <= 0 ? 0 : Math.sin(Math.PI * p) * 0.8;
        const colorKey =
          raw.borderColor !== undefined || raw.border
            ? "borderColor"
            : raw.backgroundColor !== undefined && node.tag !== "text"
              ? "backgroundColor"
              : raw.color !== undefined || node.tag === "text"
                ? "color"
                : "borderColor";
        const baseColor =
          typeof values[colorKey] === "string"
            ? (values[colorKey] as string)
            : undefined;
        if (baseColor && parseColor(baseColor)) {
          direct(colorKey, mixColor(baseColor, highlight, pulse));
        } else {
          direct("opacity", baseOpacity * (p === 0 ? 0 : 1));
        }
        break;
      }
      case "glitch": {
        const seed = effect.seed ?? 1;
        const amplitude = (effect.distance ?? 2) * Math.sin(Math.PI * p);
        const frame = Math.floor(p * 16) + seed;
        direct(
          "translateX",
          baseX + (hash(frame * 13 + seed) * 2 - 1) * amplitude,
        );
        direct(
          "translateY",
          baseY + (hash(frame * 29 + seed + 4) * 2 - 1) * amplitude * 0.5,
        );
        break;
      }
      case "custom":
        effect.apply?.(p, node);
        break;
    }
    // Keep text effects deterministic even when progress changes within a frame.
    void reveal;
  };

  let currentDirection: "enter" | "exit" = direction;
  const startProgress = direction === "enter" ? 0 : 1;
  const initialTarget = direction === "enter" ? 1 : 0;
  currentProgress = startProgress;
  applyVisual(startProgress);

  let target = initialTarget;
  let state: "idle" | "playing" | "done" | "cancelled" = "idle";
  let activeAnimation: Animation | undefined;
  let finishedResolvers = Promise.withResolvers<void>();
  let finished = finishedResolvers.promise;
  let started = false;
  let generation = 0;

  const ensurePromise = () => {
    finishedResolvers = Promise.withResolvers<void>();
    finished = finishedResolvers.promise;
  };

  const complete = (to: number) => {
    activeAnimation = undefined;
    currentProgress = to;
    applyVisual(to);
    if (to === 1) restore();
    state = "done";
    finishedResolvers.resolve();
  };

  const moveTo = (to: number, delayMs: number) => {
    const token = ++generation;
    if (
      engine.reducedMotion ||
      reduced ||
      fullDuration <= 0 ||
      (Math.abs(to - currentProgress) < 1e-6 && delayMs <= 0)
    ) {
      complete(to);
      return;
    }
    const from = currentProgress;
    const moveDuration = fullDuration * Math.abs(to - from);
    if (moveDuration <= 0) {
      if (delayMs > 0) {
        engine.defer(
          () => {
            if (token === generation && state === "playing") complete(to);
          },
          delayMs,
          () => {
            if (token === generation && state === "playing") playback.cancel();
          },
        );
        return;
      }
      complete(to);
      return;
    }
    const box = { p: from };
    const animation = engine.animate(
      box,
      { p: to },
      {
        duration: Math.max(1, moveDuration),
        delay: delayMs,
        easing: effect.easing ?? "easeOutCubic",
        onUpdate: () => {
          if (token === generation) applyVisual(box.p);
        },
      },
    );
    activeAnimation = animation;
    void animation.finished.then(() => {
      if (token !== generation || activeAnimation !== animation) return;
      if (animation.cancelled) {
        playback.cancel();
        return;
      }
      activeAnimation = undefined;
      complete(to);
    });
  };

  const playback: TransitionPlayback = {
    effect,
    get direction() {
      return currentDirection;
    },
    get duration() {
      return fullDuration;
    },
    get delay() {
      return delay;
    },
    get done() {
      return state === "done";
    },
    get finished() {
      return finished;
    },
    play() {
      if (state === "playing") return finished;
      if (state === "done") return finished;
      if (state === "cancelled") {
        state = "idle";
        currentProgress = startProgress;
        applyVisual(startProgress);
        ensurePromise();
      }
      state = "playing";
      const delayMs = started ? 0 : delay;
      started = true;
      moveTo(target, delayMs);
      return finished;
    },
    reverse() {
      target = 1 - target;
      currentDirection = target === 1 ? "enter" : "exit";
      if (state === "cancelled") {
        state = "idle";
        currentProgress = startProgress;
        applyVisual(startProgress);
        ensurePromise();
      }
      if (state === "done") {
        ensurePromise();
        state = "playing";
        moveTo(target, 0);
        return this;
      }
      if (state === "idle") return this;
      state = "playing";
      activeAnimation?.cancel();
      activeAnimation = undefined;
      moveTo(target, 0);
      return this;
    },
    finish() {
      if (state === "cancelled" || state === "done") return this;
      generation++;
      activeAnimation?.cancel();
      activeAnimation = undefined;
      complete(target);
      return this;
    },
    cancel() {
      if (state === "cancelled") return this;
      generation++;
      activeAnimation?.cancel();
      activeAnimation = undefined;
      restore();
      state = "cancelled";
      finishedResolvers.resolve();
      return this;
    },
  };

  if (options.autoPlay) void playback.play();
  return playback;
}

export function createPresetPlayback(
  node: TerminalElement,
  effect: TransitionEffect,
  options: {
    direction?: "enter" | "exit";
    duration?: number;
    delay?: number;
    reducedMotion?: boolean;
  } = {},
): TransitionPlayback {
  const delay = options.delay ?? 0;
  return createTransitionPlayback(node, effect, options.direction ?? "enter", {
    delay,
    duration: options.duration,
    reducedMotion: options.reducedMotion,
  });
}

export function createPlayable(
  node: TerminalElement,
  effect: TransitionEffect,
  direction: "enter" | "exit" = "enter",
  options: { duration?: number; delay?: number; reducedMotion?: boolean } = {},
): TransitionPlayback {
  return createTransitionPlayback(node, effect, direction, options);
}
