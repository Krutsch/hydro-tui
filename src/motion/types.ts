export type EasingName =
  | "linear"
  | "ease"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "easeInQuad"
  | "easeOutQuad"
  | "easeInOutQuad"
  | "easeInCubic"
  | "easeOutCubic"
  | "easeInOutCubic"
  | "easeInQuart"
  | "easeOutQuart"
  | "easeInOutQuart"
  | "easeInQuint"
  | "easeOutQuint"
  | "easeInOutQuint"
  | "easeInSine"
  | "easeOutSine"
  | "easeInOutSine"
  | "easeInExpo"
  | "easeOutExpo"
  | "easeInOutExpo"
  | "easeInBack"
  | "easeOutBack"
  | "easeInOutBack"
  | "in_quad"
  | "out_quad"
  | "in_out_quad"
  | "in_cubic"
  | "out_cubic"
  | "in_out_cubic"
  | "in_out_sine"
  | "out_expo"
  | "in_out_circle";

export type Easing = (t: number) => number;

export interface SpringConfig {
  kind?: "spring";
  stiffness?: number;
  damping?: number;
  mass?: number;
  initialVelocity?: number;
  overshootClamping?: boolean;
  restDelta?: number;
  restSpeed?: number;
  duration?: number;
}

export interface AnimationOptions {
  duration?: number;
  delay?: number;
  easing?: EasingName | Easing;
  spring?: SpringConfig;
  loop?: boolean | number;
  alternate?: boolean;
  direction?: "normal" | "reverse";
  fill?: "none" | "forwards" | "backwards" | "both";
  onStart?: () => void;
  onUpdate?: (progress: number) => void;
  onComplete?: () => void;
  onLoop?: (iteration: number) => void;
  /** Reduce motion policy override for this animation. */
  reducedMotion?: boolean;
}

export interface TransitionPreset {
  enter?: TransitionEffect;
  exit?: TransitionEffect;
}

export interface TransitionEffect {
  name:
    | "fade"
    | "slide"
    | "move"
    | "expand"
    | "collapse"
    | "wipe"
    | "dissolve"
    | "typewriter"
    | "scramble"
    | "sweep"
    | "glitch"
    | "crossfade"
    | "custom";
  duration?: number;
  delay?: number;
  easing?: EasingName | Easing;
  from?: "left" | "right" | "top" | "bottom";
  distance?: number;
  axis?: "horizontal" | "vertical";
  color?: string;
  seed?: number;
  chars?: string;
  reducedMotion?: boolean;
  apply?: (progress: number, node: unknown) => void;
}
