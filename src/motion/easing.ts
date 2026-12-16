import type { Easing, EasingName } from "./types.js";

const pow = (n: number) => (t: number) => t ** n;
const inQuad = pow(2);
const inCubic = pow(3);
const inQuart = pow(4);
const inQuint = pow(5);
const out =
  (fn: Easing): Easing =>
  (t) =>
    1 - fn(1 - t);
const inOut =
  (fn: Easing): Easing =>
  (t) =>
    t < 0.5 ? fn(t * 2) / 2 : 1 - fn((1 - t) * 2) / 2;
const inSine: Easing = (t) => 1 - Math.cos((t * Math.PI) / 2);
const outSine: Easing = (t) => Math.sin((t * Math.PI) / 2);
const outCubic = out(inCubic);
const inExpo: Easing = (t) => (t === 0 ? 0 : 2 ** (10 * t - 10));
const outExpo: Easing = (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t));
const inCircle: Easing = (t) => 1 - Math.sqrt(Math.max(0, 1 - t * t));
const outCircle: Easing = (t) => Math.sqrt(Math.max(0, 1 - (t - 1) ** 2));
const c1 = 1.70158;
const c3 = c1 + 1;
const inBack: Easing = (t) => c3 * t ** 3 - c1 * t ** 2;
const outBack: Easing = (t) => 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
const inOutBack: Easing = (t) =>
  t < 0.5
    ? ((2 * t) ** 2 * ((c1 + 1) * 2 * t - c1)) / 2
    : ((2 * t - 2) ** 2 * ((c1 + 1) * (t * 2 - 2) + c1) + 2) / 2;

const easings: Record<string, Easing> = {
  linear: (t) => t,
  ease: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  easeIn: inCubic,
  easeOut: outCubic,
  easeInOut: inOut(inCubic),
  easeInQuad: inQuad,
  easeOutQuad: out(inQuad),
  easeInOutQuad: inOut(inQuad),
  easeInCubic: inCubic,
  easeOutCubic: out(inCubic),
  easeInOutCubic: inOut(inCubic),
  easeInQuart: inQuart,
  easeOutQuart: out(inQuart),
  easeInOutQuart: inOut(inQuart),
  easeInQuint: inQuint,
  easeOutQuint: out(inQuint),
  easeInOutQuint: inOut(inQuint),
  easeInSine: inSine,
  easeOutSine: outSine,
  easeInOutSine: inOut(inSine),
  easeInExpo: inExpo,
  easeOutExpo: outExpo,
  easeInOutExpo: inOut(inExpo),
  easeInBack: inBack,
  easeOutBack: outBack,
  easeInOutBack: inOutBack,
  easeInCircle: inCircle,
  easeOutCircle: outCircle,
  easeInOutCircle: inOut(inCircle),
  in_quad: inQuad,
  out_quad: out(inQuad),
  in_out_quad: inOut(inQuad),
  in_cubic: inCubic,
  out_cubic: out(inCubic),
  in_out_cubic: inOut(inCubic),
  in_out_sine: inOut(inSine),
  out_expo: outExpo,
  in_out_circle: inOut(inCircle),
};
const aliases: Record<string, string> = {
  in: "easeIn",
  out: "easeOut",
  inOut: "easeInOut",
  easeInOutQuad: "easeInOutQuad",
  easeInOutCubic: "easeInOutCubic",
  easeOutCirc: "easeOutCircle",
  easeInCirc: "easeInCircle",
  easeInOutCirc: "easeInOutCircle",
  quadratic: "easeInOutQuad",
  cubic: "easeInOutCubic",
};

export const easingNames = Object.freeze(
  Object.keys(easings).filter((k) => !k.includes("_")),
);

export function getEasing(easing: EasingName | Easing | undefined): Easing {
  if (typeof easing === "function") return easing;
  const name = easing ? (aliases[easing] ?? easing) : "easeOutCubic";
  const found = easings[name];
  if (!found) throw new TypeError(`Unknown easing "${String(easing)}"`);
  return found;
}

export const easing = easings as Record<EasingName, Easing>;
export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Easing {
  const sample = (a: number, b: number, t: number) =>
    ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  const slope = (a: number, b: number, t: number) =>
    3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  return (t) => {
    if (t <= 0 || t >= 1) return t;
    let u = t;
    for (let i = 0; i < 8; i++) {
      const x = sample(x1, x2, u) - t;
      if (Math.abs(x) < 1e-6) break;
      const d = slope(x1, x2, u);
      if (Math.abs(d) < 1e-6) break;
      u -= x / d;
    }
    return sample(y1, y2, Math.min(1, Math.max(0, u)));
  };
}
