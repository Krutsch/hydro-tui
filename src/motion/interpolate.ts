import type { StyleProps } from "../types.js";

const NAMED: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  cyan: "#00ffff",
  magenta: "#ff00ff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  maroon: "#800000",
  olive: "#808000",
  lime: "#00ff00",
  teal: "#008080",
  navy: "#000080",
  purple: "#800080",
  orange: "#ffa500",
  pink: "#ffc0cb",
  transparent: "#00000000",
};

export interface ColorRGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(input: string): ColorRGBA | undefined {
  let value = input.trim().toLowerCase();
  if (NAMED[value]) value = NAMED[value]!;
  const hex = /^#([0-9a-f]{3,8})$/.exec(value)?.[1];
  if (hex) {
    if (hex.length === 3 || hex.length === 4) {
      return {
        r: parseInt(hex[0]! + hex[0]!, 16),
        g: parseInt(hex[1]! + hex[1]!, 16),
        b: parseInt(hex[2]! + hex[2]!, 16),
        a: hex.length === 4 ? parseInt(hex[3]! + hex[3]!, 16) / 255 : 1,
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
  }
  const rgb = /^rgba?\(([^)]+)\)$/.exec(value)?.[1];
  if (rgb) {
    const parts = rgb.split(/[, /]+/).map(Number);
    if (
      parts.length >= 3 &&
      parts.length <= 4 &&
      parts.every(Number.isFinite)
    ) {
      return {
        r: clamp(parts[0]!, 0, 255),
        g: clamp(parts[1]!, 0, 255),
        b: clamp(parts[2]!, 0, 255),
        a: parts[3] === undefined ? 1 : clamp(parts[3], 0, 1),
      };
    }
  }
  return undefined;
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}
function byte(v: number) {
  return Math.round(clamp(v, 0, 255));
}

export function toHex(color: ColorRGBA): string {
  const h = (v: number) => byte(v).toString(16).padStart(2, "0");
  return `#${h(color.r)}${h(color.g)}${h(color.b)}${color.a < 0.999 ? h(color.a * 255) : ""}`;
}

export function mixColor(from: string, to: string, t: number): string {
  const a = parseColor(from),
    b = parseColor(to);
  if (!a || !b) return t < 0.5 ? from : to;
  return toHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
    a: a.a + (b.a - a.a) * t,
  });
}

export function relativeLuminance(color: string): number | undefined {
  const rgba = parseColor(color);
  if (!rgba) return undefined;
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel(rgba.r) +
    0.7152 * channel(rgba.g) +
    0.0722 * channel(rgba.b)
  );
}

/** WCAG contrast ratio between two colors (1..21), or undefined if unparseable. */
export function contrastRatio(a: string, b: string): number | undefined {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  if (l1 === undefined || l2 === undefined) return undefined;
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function isColorProperty(name: string, value: unknown): value is string {
  return (
    typeof value === "string" &&
    /(color|background|fg|bg)$/i.test(name) &&
    parseColor(value) !== undefined
  );
}

/** Interpolates numbers and colors; other values are held until the end of the transition. */
export function interpolate(from: unknown, to: unknown, t: number): unknown {
  if (typeof from === "number" && typeof to === "number") {
    const value = from + (to - from) * t;
    return Number.isInteger(from) && Number.isInteger(to) ? value : value;
  }
  if (
    typeof from === "string" &&
    typeof to === "string" &&
    parseColor(from) &&
    parseColor(to)
  ) {
    return mixColor(from, to, t);
  }
  if (Array.isArray(from) && Array.isArray(to) && from.length === to.length) {
    return from.map((v, i) => interpolate(v, to[i], t));
  }
  if (from && to && typeof from === "object" && typeof to === "object") {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(to)) {
      const next = (to as Record<string, unknown>)[key];
      const prev = (from as Record<string, unknown>)[key];
      result[key] = prev === undefined ? next : interpolate(prev, next, t);
    }
    return result;
  }
  return t < 1 ? from : to;
}

/** Resolve semantic color tokens against a theme. */
export function resolveColor(
  value: unknown,
  colors: Record<string, string>,
): unknown {
  if (typeof value !== "string") return value;
  if (colors[value] !== undefined) return colors[value];
  const camel = value.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  return colors[camel] ?? value;
}

export function hexToRgb(value: string): [number, number, number] | undefined {
  const color = parseColor(value);
  if (!color) return undefined;
  return [byte(color.r), byte(color.g), byte(color.b)];
}

export function quantizeColor(
  value: string,
  mode: "truecolor" | "ansi256" | "ansi" | "none",
): string {
  if (mode === "none") return "";
  if (mode === "truecolor") return value;
  const rgb = hexToRgb(value);
  if (!rgb) return value;
  if (mode === "ansi256") {
    const [r, g, b] = rgb;
    if (r === g && g === b) {
      if (r < 4) return "#000000";
      if (r > 246) return "#ffffff";
      const v = 8 + Math.min(23, Math.max(0, Math.round((r - 8) / 10))) * 10;
      return `#${v.toString(16).padStart(2, "0").repeat(3)}`;
    }
    const c = (v: number) => Math.round((v / 255) * 5);
    const levels = [0, 95, 135, 175, 215, 255];
    return `#${[c(r), c(g), c(b)].map((i) => levels[i]!.toString(16).padStart(2, "0")).join("")}`;
  }
  const names = [
    "#000000",
    "#800000",
    "#008000",
    "#808000",
    "#000080",
    "#800080",
    "#008080",
    "#c0c0c0",
    "#808080",
    "#ff0000",
    "#00ff00",
    "#ffff00",
    "#0000ff",
    "#ff00ff",
    "#00ffff",
    "#ffffff",
  ];
  let best = names[0]!,
    bestDistance = Infinity;
  for (const name of names) {
    const other = hexToRgb(name)!;
    const d =
      (rgb[0] - other[0]) ** 2 +
      (rgb[1] - other[1]) ** 2 +
      (rgb[2] - other[2]) ** 2;
    if (d < bestDistance) {
      bestDistance = d;
      best = name;
    }
  }
  return best;
}

export function resolveAnimatedProps(
  props: StyleProps,
  themeColors: Record<string, string>,
): StyleProps {
  const out: StyleProps = {};
  for (const [key, value] of Object.entries(props))
    out[key] = resolveColor(value, themeColors);
  return out;
}
