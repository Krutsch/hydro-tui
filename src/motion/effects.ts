import type { TransitionEffect } from "./types.js";
import type { TerminalElement } from "../types.js";
import { isElementNode } from "./runtime.js";
import {
  fade,
  slide,
  move,
  expand as expandEffect,
  collapse as collapseEffect,
  wipe,
  dissolve,
  typewriter,
  scramble,
  sweep,
  glitch,
  crossfade,
  createTransitionPlayback,
  type TransitionPlayback,
  type TransitionOptions,
  type SlideOptions,
  type ExpandOptions,
  type TextTransitionOptions,
} from "./transitions.js";

export { createTransitionPlayback, type TransitionPlayback };

export type PlayableEffect = TransitionPlayback;

function make(
  node: TerminalElement,
  effect: TransitionEffect,
  direction: "enter" | "exit",
  reducedMotion?: boolean,
): TransitionPlayback {
  return createTransitionPlayback(node, effect, direction, { reducedMotion });
}

export function fadeIn(
  node: TerminalElement,
  options: TransitionOptions = {},
): TransitionPlayback {
  return make(node, fade(options), "enter", options.reducedMotion);
}
export function fadeOut(
  node: TerminalElement,
  options: TransitionOptions = {},
): TransitionPlayback {
  return make(node, fade(options), "exit", options.reducedMotion);
}
export function slideIn(
  node: TerminalElement,
  options: SlideOptions = {},
): TransitionPlayback {
  return make(node, slide(options), "enter", options.reducedMotion);
}
export function slideOut(
  node: TerminalElement,
  options: SlideOptions = {},
): TransitionPlayback {
  return make(node, slide(options), "exit", options.reducedMotion);
}
export function moveIn(
  node: TerminalElement,
  options: SlideOptions = {},
): TransitionPlayback {
  return make(node, move(options), "enter", options.reducedMotion);
}
export function moveOut(
  node: TerminalElement,
  options: SlideOptions = {},
): TransitionPlayback {
  return make(node, move(options), "exit", options.reducedMotion);
}
export function expand(
  node: TerminalElement,
  options?: ExpandOptions,
): TransitionPlayback;
export function expand(options?: ExpandOptions): TransitionEffect;
export function expand(
  arg: TerminalElement | ExpandOptions = {},
  options: ExpandOptions = {},
): TransitionPlayback | TransitionEffect {
  if (isElementNode(arg))
    return make(arg, expandEffect(options), "enter", options.reducedMotion);
  return expandEffect(arg as ExpandOptions);
}
export function collapse(
  node: TerminalElement,
  options?: ExpandOptions,
): TransitionPlayback;
export function collapse(options?: ExpandOptions): TransitionEffect;
export function collapse(
  arg: TerminalElement | ExpandOptions = {},
  options: ExpandOptions = {},
): TransitionPlayback | TransitionEffect {
  if (isElementNode(arg))
    return make(arg, collapseEffect(options), "exit", options.reducedMotion);
  return collapseEffect(arg as ExpandOptions);
}
export function wipeIn(
  node: TerminalElement,
  options: SlideOptions = {},
): TransitionPlayback {
  return make(node, wipe(options), "enter", options.reducedMotion);
}
export function wipeOut(
  node: TerminalElement,
  options: SlideOptions = {},
): TransitionPlayback {
  return make(node, wipe(options), "exit", options.reducedMotion);
}
export function dissolveIn(
  node: TerminalElement,
  options: TextTransitionOptions = {},
): TransitionPlayback {
  return make(node, dissolve(options), "enter", options.reducedMotion);
}
export function dissolveOut(
  node: TerminalElement,
  options: TextTransitionOptions = {},
): TransitionPlayback {
  return make(node, dissolve(options), "exit", options.reducedMotion);
}
export function typewriterIn(
  node: TerminalElement,
  options: TextTransitionOptions = {},
): TransitionPlayback {
  return make(node, typewriter(options), "enter", options.reducedMotion);
}
export function scrambleIn(
  node: TerminalElement,
  options: TextTransitionOptions = {},
): TransitionPlayback {
  return make(node, scramble(options), "enter", options.reducedMotion);
}
export function sweepIn(
  node: TerminalElement,
  options: TransitionOptions & { color?: string } = {},
): TransitionPlayback {
  return make(node, sweep(options), "enter", options.reducedMotion);
}
export function glitchIn(
  node: TerminalElement,
  options: TransitionOptions & { distance?: number; seed?: number } = {},
): TransitionPlayback {
  return make(node, glitch(options), "enter", options.reducedMotion);
}
export function crossfadeIn(
  node: TerminalElement,
  options: TransitionOptions = {},
): TransitionPlayback {
  return make(node, crossfade(options), "enter", options.reducedMotion);
}
export function crossfadeOut(
  node: TerminalElement,
  options: TransitionOptions = {},
): TransitionPlayback {
  return make(node, crossfade(options), "exit", options.reducedMotion);
}
export function reveal(
  node: TerminalElement,
  options: ExpandOptions = {},
): TransitionPlayback {
  return expand(node, options);
}
