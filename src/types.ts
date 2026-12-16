import type {
  ReactiveSignal,
  RendererChild,
  RendererBinding,
  RendererBlock,
  ReadableSignal,
} from "hydro-js/renderer";
import type {
  AnimationOptions,
  EasingName,
  SpringConfig,
  TransitionPreset,
} from "./motion/types.js";

export type {
  ReactiveSignal,
  RendererChild,
  RendererBinding,
  RendererBlock,
  ReadableSignal,
};
export type Child = RendererChild<TerminalElement>;
export type Signal<Value> = ReactiveSignal<Value>;

export type NodeKind = "element" | "text" | "anchor";

export type PropValue = unknown;
export type LooseProps = Record<string, unknown>;

export interface StyleProps {
  width?: number | "auto" | `${number}%`;
  height?: number | "auto" | `${number}%`;
  minWidth?: number | `${number}%`;
  maxWidth?: number | `${number}%`;
  minHeight?: number | `${number}%`;
  maxHeight?: number | `${number}%`;
  flexGrow?: number;
  flexShrink?: number;
  flexBasis?: number | "auto" | `${number}%`;
  flexDirection?: "row" | "column" | "row-reverse" | "column-reverse";
  flexWrap?: "nowrap" | "wrap" | "wrap-reverse";
  alignItems?: "flex-start" | "center" | "flex-end" | "stretch";
  alignContent?:
    | "flex-start"
    | "center"
    | "flex-end"
    | "stretch"
    | "space-between"
    | "space-around";
  alignSelf?: "auto" | "flex-start" | "center" | "flex-end" | "stretch";
  justifyContent?:
    | "flex-start"
    | "center"
    | "flex-end"
    | "space-between"
    | "space-around"
    | "space-evenly";
  position?: "relative" | "absolute" | "static";
  overflow?: "visible" | "hidden" | "scroll";
  top?: number | "auto" | `${number}%`;
  right?: number | "auto" | `${number}%`;
  bottom?: number | "auto" | `${number}%`;
  left?: number | "auto" | `${number}%`;
  gap?: number | `${number}%`;
  rowGap?: number | `${number}%`;
  columnGap?: number | `${number}%`;
  padding?: number;
  paddingX?: number;
  paddingY?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  margin?: number | "auto";
  marginX?: number | "auto";
  marginY?: number | "auto";
  marginTop?: number | "auto";
  marginRight?: number | "auto";
  marginBottom?: number | "auto";
  marginLeft?: number | "auto";
  border?:
    | boolean
    | "single"
    | "double"
    | "rounded"
    | "bold"
    | "dashed"
    | "dotted"
    | "heavy"
    | "none"
    | ("top" | "right" | "bottom" | "left")[];
  borderStyle?: string;
  borderColor?: string;
  focusedBorderColor?: string;
  backgroundColor?: string;
  color?: string;
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean | "double";
  strikethrough?: boolean;
  /** Terminal blink attribute. Avoid relying on it for essential content:
   * flashing content can trigger photosensitive reactions (WCAG 2.3.1). */
  blink?: boolean;
  inverse?: boolean;
  hidden?: boolean;
  opacity?: number;
  translateX?: number;
  translateY?: number;
  rotate?: number;
  zIndex?: number;
  visible?: boolean;
  title?: string;
  titleColor?: string;
  titleAlignment?: "left" | "center" | "right";
  bottomTitle?: string;
  bottomTitleAlignment?: "left" | "center" | "right";
  textAlign?: "left" | "center" | "right";
  wrapMode?: "none" | "char" | "word";
  truncate?: boolean;
  selectable?: boolean;
  focusable?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  hover?: StyleProps;
  focus?: StyleProps;
  pressed?: StyleProps;
  active?: StyleProps;
  animate?: AnimationsConfig;
  transition?: TransitionPreset;
  enter?: TransitionPreset;
  exit?: TransitionPreset;
  onPress?: () => void;
  onClick?: (event: unknown) => void;
  onInput?: (value: string) => void;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => void;
  onKeyDown?: (event: unknown) => void;
  onMouseDown?: (event: unknown) => void;
  onMouseUp?: (event: unknown) => void;
  onMouseMove?: (event: unknown) => void;
  onMouseEnter?: (event: unknown) => void;
  onMouseLeave?: (event: unknown) => void;
  onMouseScroll?: (event: unknown) => void;
  onPaste?: (text: string) => void;
  ref?:
    | ((node: TerminalElement | null) => void)
    | { current: TerminalElement | null };
  [key: string]: unknown;
}

export type AnimatableProperty = string;
export type AnimationsConfig = Partial<
  Record<string, AnimationOptions | SpringConfig | string | boolean>
>;

export interface TerminalNodeBase {
  readonly kind: NodeKind;
  parent: TerminalNode | null;
  children: TerminalNode[];
  props: Record<string, unknown>;
}

export interface TerminalElement extends TerminalNodeBase {
  readonly kind: "element";
  tag: string;
}

export interface TerminalText extends TerminalNodeBase {
  readonly kind: "text";
  value: string;
}

export interface TerminalAnchor extends TerminalNodeBase {
  readonly kind: "anchor";
}

export type TerminalNode = TerminalElement | TerminalText | TerminalAnchor;
export type TerminalRoot = { kind: "root"; children: TerminalNode[] };

export type ColorMode = "truecolor" | "ansi256" | "ansi" | "none";
export type WidthMethod = "wcwidth" | "unicode" | "unicode-wide";

export interface TerminalCapabilities {
  width: number;
  height: number;
  colorMode: ColorMode;
  unicode: boolean;
  motion: boolean;
  mouse: boolean;
  trueColor: boolean;
}

export interface MotionConfig {
  duration?: number;
  fps?: number;
  reducedMotion?: boolean;
}

export interface AppOptions {
  width?: number | "auto";
  height?: number | "auto";
  /** Automatic one-frame plain output when stdout is not a TTY, or force a mode. */
  output?: "auto" | "terminal" | "plain";
  screenMode?: "alternate-screen" | "main-screen" | "split-footer";
  footerHeight?: number;
  /** Upper bound for on-demand renders after state changes (default 600). */
  maxFps?: number;
  /** Target frame rate for the renderer's live loop (default 30). */
  targetFps?: number;
  theme?: string | Theme;
  motion?: MotionConfig;
  mouse?: boolean;
  exitOnCtrlC?: boolean;
  /** Use an existing app-level or testing renderer context. */
  renderer?: unknown;
  root?: TerminalRoot;
  backend?: Backend;
}

export interface Theme {
  name: string;
  colors: Record<string, string>;
  border: NonNullable<StyleProps["border"]>;
  motion?: { fast?: number; normal?: number; slow?: number };
  borderColor?: string;
}

export interface StyleContext {
  theme: Theme;
  capabilities: TerminalCapabilities;
}

export interface FocusableEntry {
  id: string;
  node: TerminalElement;
  group?: string;
  order: number;
  disabled: () => boolean;
}

export interface KeyEventLike {
  name: string;
  ctrl: boolean;
  meta: boolean;
  alt?: boolean;
  shift: boolean;
  /** True while an IME composition is in progress (Enter must not submit). */
  composing?: boolean;
  sequence?: string;
  preventDefault(): void;
  stopPropagation(): void;
}

export interface Backend {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly renderer: unknown;
  capabilities(): TerminalCapabilities;
  setRoot?(root: TerminalRoot): void;
  createElement(node: TerminalElement, tag: string): unknown;
  createText(node: TerminalText): unknown;
  createAnchor(node: TerminalAnchor): unknown;
  insert(
    parent: TerminalNodeBase | TerminalRoot,
    node: TerminalNode,
    before: TerminalNode | null,
  ): void;
  remove(parent: TerminalNodeBase | TerminalRoot, node: TerminalNode): void;
  setText(node: TerminalText, value?: string): void;
  patch(
    node: TerminalNode,
    name: string,
    previous: unknown,
    next: unknown,
  ): void;
  dispose(node: TerminalNode): void;
  focus(node: TerminalElement): void;
  blur(node: TerminalElement): void;
  onResize(listener: (width: number, height: number) => void): () => void;
  onKey(listener: (event: KeyEventLike) => void): () => void;
  onFrame(
    callback: (deltaMs: number) => void,
    active: () => boolean,
    fps?: number,
  ): () => void;
  requestRender(): void;
  capture(): string;
  snapshot?(): unknown;
  start?(): void;
  destroy(): void;
  flush?(): Promise<void>;
  beep?(): void;
  copy?(text: string): boolean;
}

export interface InteractiveState {
  hover: boolean;
  focused: boolean;
  pressed: boolean;
  disabled: boolean;
}

export interface App {
  readonly h: (
    tag: string | Component<LooseProps> | symbol,
    props?: Record<string, unknown> | null,
    ...children: Child[]
  ) => Child;
  readonly bind: {
    <Source>(
      source: ReadableSignal<Source>,
      project?: undefined,
    ): RendererBinding<Source | undefined>;
    <Source, Value>(
      source: ReadableSignal<Source>,
      project: (value: Source | undefined) => Value,
    ): RendererBinding<Value>;
  };
  readonly block: <Value>(
    source: ReadableSignal<Value>,
    build: (value: Value | undefined) => Child,
  ) => RendererBlock<TerminalElement>;
  readonly reactive: typeof import("hydro-js/renderer").reactive;
  readonly getValue: typeof import("hydro-js/renderer").getValue;
  readonly unset: typeof import("hydro-js/renderer").unset;
  mount(build: () => Child): () => void;
  unmount(): void;
  exit(code?: number): void;
  readonly width: import("hydro-js/renderer").ReadableSignal<number>;
  readonly height: import("hydro-js/renderer").ReadableSignal<number>;
  readonly capabilities: TerminalCapabilities;
  readonly motion: import("./motion/engine.js").MotionEngine;
  readonly theme: {
    get(): Theme;
    set(theme: string | Theme): void;
    readonly signal: ReadableSignal<Theme | undefined>;
  };
  readonly focus: {
    next(group?: string): void;
    previous(group?: string): void;
    set(id: string): void;
    clear(): void;
    current(): string | undefined;
    readonly id: ReadableSignal<string | undefined>;
    group(name?: string): FocusGroup;
  };
  keymap(bindings: Record<string, (event: KeyEventLike) => void>): () => void;
  animate(
    target: unknown,
    props: Record<string, unknown>,
    options?: AnimationOptions,
  ): import("./motion/animation.js").Animation;
  copy(text: string): boolean;
  beep(): void;
  on(event: string, handler: (...args: unknown[]) => void): () => void;
  readonly events: import("node:events").EventEmitter;
  readonly backend: Backend;
  readonly root: TerminalRoot;
  readExit: () => Promise<number>;
  readonly exiting: boolean;
}

export interface FocusGroup {
  next(): void;
  previous(): void;
  focus(id: string): void;
  readonly current: ReadableSignal<string | undefined>;
}

export type Component<
  Props extends Record<string, unknown> = Record<string, unknown>,
> = (props: Props & { children?: Child | Child[] }) => Child;

export function isSignal(value: unknown): value is ReadableSignal<unknown> {
  return typeof value === "function" && value.length <= 1;
}

export type { EasingName, AnimationOptions, SpringConfig, TransitionPreset };
