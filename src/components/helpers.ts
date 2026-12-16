import { reactiveSymbol } from "hydro-js/reactivity";
import { getValue } from "hydro-js/renderer";
import { requireApp } from "../context.js";
import type { Child, ReadableSignal, StyleProps, Theme } from "../types.js";
import type { InternalApp } from "../app.js";

export function getApp(): InternalApp {
  return requireApp() as InternalApp;
}

export function isSignalLike<T = unknown>(
  value: unknown,
): value is ReadableSignal<T> {
  return (
    (typeof value === "function" ||
      (typeof value === "object" && value !== null)) &&
    reactiveSymbol in (value as object)
  );
}

export function readValue<T>(value: T | ReadableSignal<T>, fallback?: T): T {
  if (isSignalLike<T>(value)) {
    const result = getValue(value);
    return (result === undefined ? fallback : result) as T;
  }
  return (value === undefined ? fallback : value) as T;
}

export function toSignal<T>(
  value: T | ReadableSignal<T>,
  fallback: T,
): ReadableSignal<T> {
  if (isSignalLike<T>(value)) return value;
  return getApp().reactive(
    value === undefined ? fallback : value,
  ) as ReadableSignal<T>;
}

/** Write to a (possibly derived) signal without throwing on read-only ones. */
export function tryWriteSignal(signal: unknown, value: unknown): void {
  try {
    (signal as (next: unknown) => void)(value);
  } catch {
    /* derived/read-only signal */
  }
}

export function childArgs(children: Child | Child[] | undefined): Child[] {
  if (children === undefined) return [];
  if (Array.isArray(children)) return children as Child[];
  return [children];
}

export function mergeStyles(
  ...parts: (StyleProps | undefined | null | false)[]
): StyleProps {
  return Object.assign({}, ...parts.filter(Boolean));
}

export function themeColor(token: string, fallback?: string): string {
  const app = getApp();
  const theme = app.theme.get();
  return theme.colors[token] ?? fallback ?? token;
}

export function formatNumber(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "0";
  return digits > 0 ? value.toFixed(digits) : String(Math.round(value));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function stripUndefined<T extends Record<string, unknown>>(
  obj: T,
): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj))
    if (value !== undefined) out[key] = value;
  return out as Partial<T>;
}

export function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

export function makeThemeAwareStyle(
  props: Record<string, unknown>,
  theme: Theme,
): Record<string, unknown> {
  void theme;
  return props;
}

/** Simple grapheme segmenter shared by text/data components. */
export function splitGraphemes(value: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value),
      (part) => part.segment,
    );
  }
  return Array.from(value);
}

export function textWidth(value: string): number {
  let width = 0;
  for (const ch of splitGraphemes(value)) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0x200d || (code >= 0xfe00 && code <= 0xfe0f)) continue;
    if (
      code >= 0x1100 &&
      (code <= 0x115f ||
        code === 0x2329 ||
        code === 0x232a ||
        (code >= 0x2e80 && code <= 0xa4cf) ||
        (code >= 0xac00 && code <= 0xd7a3) ||
        (code >= 0xf900 && code <= 0xfaff) ||
        (code >= 0xfe10 && code <= 0xfe19) ||
        (code >= 0xfe30 && code <= 0xfe6f) ||
        (code >= 0xff00 && code <= 0xff60) ||
        (code >= 0xffe0 && code <= 0xffe6) ||
        (code >= 0x1f300 && code <= 0x1faff) ||
        (code >= 0x20000 && code <= 0x3fffd))
    )
      width += 2;
    else width += 1;
  }
  return width;
}

export function padEndVisible(value: string, width: number): string {
  const current = textWidth(value);
  return current >= width ? value : value + " ".repeat(width - current);
}

export function fitVisible(value: string, width: number): string {
  if (width <= 0) return "";
  let out = "";
  let used = 0;
  for (const ch of splitGraphemes(value)) {
    const w = textWidth(ch);
    if (used + w > width) break;
    out += ch;
    used += w;
  }
  return out + " ".repeat(Math.max(0, width - used));
}
