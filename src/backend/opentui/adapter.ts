import {
  ASCIIFontRenderable,
  BoxRenderable,
  DiffRenderable,
  FrameBufferRenderable,
  ImageRenderable,
  InputRenderable,
  InputRenderableEvents,
  Renderable,
  ScrollBoxRenderable,
  SelectRenderable,
  SliderRenderable,
  TabSelectRenderable,
  TextareaRenderable,
  TextAttributes,
  TextNodeRenderable,
  TextRenderable,
  type CliRenderer,
  type KeyEvent,
  type MouseEvent,
  type RenderContext,
  type SelectOption,
  type TabSelectOption,
} from "@opentui/core";
import type {
  Backend,
  ColorMode,
  KeyEventLike,
  TerminalCapabilities,
  TerminalElement,
  TerminalNode,
  TerminalRoot,
  TerminalText,
} from "../../types.js";
import { quantizeColor } from "../../motion/interpolate.js";

class InvisibleAnchor extends Renderable {
  constructor(ctx: RenderContext) {
    super(ctx, { visible: false });
  }
}

type Handler = (...args: unknown[]) => unknown;
type AnyRecord = Record<string, unknown>;

function rec(value: unknown): AnyRecord {
  return value as AnyRecord;
}

interface RendererExtras {
  captureCharFrame?: () => string;
  captureSpans?: () => unknown;
  flush?: () => Promise<void> | void;
  stdout?: { write?: (chunk: string) => unknown };
  copyToClipboard?: (text: string) => unknown;
  copyToOSClipboard?: (text: string) => unknown;
  isDestroyed?: boolean;
}

function rendererExtras(renderer: CliRenderer): RendererExtras {
  return renderer as unknown as RendererExtras;
}

// deno-lint-ignore no-control-regex -- intentionally matching C0/C1 controls
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

/**
 * Strip terminal escape sequences and C0/C1 control characters (except
 * newline/tab) from untrusted text before it reaches the cell buffer.
 * OpenTUI encodes cells itself, so raw escapes would otherwise degrade
 * into garbage glyphs; removing them here keeps log/markdown/code text
 * faithful and prevents any chance of control-sequence injection.
 */
export function sanitizeTerminalText(value: string): string {
  if (value.includes("\x1b")) {
    value = value
      // deno-lint-ignore no-control-regex -- intentionally matching OSC sequences
      .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
      // deno-lint-ignore no-control-regex -- intentionally matching CSI sequences
      .replace(/\x1b\[[0-9;:?]*[ -/]*[@-~]/g, "")
      // deno-lint-ignore no-control-regex -- intentionally matching Fe/Fs escapes
      .replace(/\x1b[@-Z\\-_]/g, "");
  }
  return value.replace(CONTROL_CHARACTERS, "");
}

function updateTextNode(node: TextNodeRenderable, text: string): void {
  if (node.children.length === 1 && typeof node.children[0] === "string") {
    if (node.children[0] !== text) node.replace(text, 0);
  } else {
    node.children = [text];
  }
}

const nestedRoots = new WeakSet<TextNodeRenderable>();

// OpenTUI's root text node only notifies its own TextRenderable. When it is
// nested inside another textual parent, updates must also reach that parent.
function propagateNestedRootRender(node: TextNodeRenderable): void {
  if (nestedRoots.has(node)) return;
  nestedRoots.add(node);
  const requestRender = node.requestRender.bind(node);
  node.requestRender = () => {
    requestRender();
    node.parent?.requestRender();
  };
}

type Attachment = Renderable | TextNodeRenderable;
interface NodeState {
  node: TerminalNode;
  ctx: RenderContext;
  main?: Renderable;
  textNode?: TextNodeRenderable;
  attachedParent?: TerminalNode | TerminalRoot;
  attachedTo?: Attachment;
  attachedChild?: Attachment;
  activeAttachment?: Attachment;
  handlers: Record<string, Handler | undefined>;
  attrs: number;
  eventsBound?: boolean;
  rawValue?: string;
  suppressNative?: boolean;
  sliderOnChange?: (value: number) => void;
}

const LAYOUT_KEYS = new Set([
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
  "layoutMode",
  "aspectRatio",
  "boxSizing",
  "zIndex",
]);

const DEFAULT_RESET: Record<string, unknown> = {
  backgroundColor: undefined,
  borderColor: undefined,
  color: undefined,
  opacity: 1,
  translateX: 0,
  translateY: 0,
  visible: true,
  bold: false,
  dim: false,
  italic: false,
  underline: false,
  strikethrough: false,
  blink: false,
  inverse: false,
  hidden: false,
};

function normalizeColor(
  value: unknown,
  colorMode: ColorMode,
): string | undefined {
  if (typeof value !== "string") return undefined;
  const quantized = quantizeColor(value, colorMode);
  return quantized || undefined;
}

function rawChildren(parent: Attachment): unknown[] {
  if (parent instanceof TextRenderable)
    return parent.textNode.children as unknown[];
  if (parent instanceof TextNodeRenderable) return parent.children as unknown[];
  return (parent as Renderable).getChildren() as unknown[];
}

function insertionIndex(
  parent: Attachment,
  before?: Attachment | null,
): number | undefined {
  if (!before) return undefined;
  const children = rawChildren(parent);
  const index = children.indexOf(before);
  if (index < 0) throw new Error("Anchor is not a child of the given parent");
  // For Renderable parents the array already excludes strings; for text parents
  // raw TextNode children carry strings too, and add() indexes the raw array.
  return index;
}

function insertAttachment(
  parent: Attachment,
  child: Attachment,
  before?: Attachment | null,
): void {
  if (child === before) return;
  const index = insertionIndex(parent, before);
  if (
    parent instanceof TextNodeRenderable ||
    parent instanceof TextRenderable
  ) {
    parent.add(child as TextNodeRenderable, index);
  } else {
    if (index === undefined) (parent as Renderable).add(child as Renderable);
    else (parent as Renderable).add(child as Renderable, index);
  }
}

export class OpenTUIBackend implements Backend {
  readonly name = "opentui";
  readonly renderer: CliRenderer;
  private readonly states = new WeakMap<object, NodeState>();
  private readonly roots = new WeakMap<
    TerminalRoot,
    { renderable: Renderable }
  >();
  private readonly resizeListeners = new Set<(w: number, h: number) => void>();
  private readonly keyListeners = new Set<(event: KeyEventLike) => void>();
  private readonly stopFrameSources = new Set<() => void>();
  private colorMode: ColorMode = "truecolor";
  private destroyed = false;
  private unsubscribeResize?: () => void;
  private unsubscribeKey?: () => void;
  private mouseEnabled = true;
  private rootRenderable?: Renderable;

  constructor(
    renderer: CliRenderer,
    options: { colorMode?: ColorMode; mouse?: boolean } = {},
  ) {
    this.renderer = renderer;
    this.colorMode = options.colorMode ?? "truecolor";
    this.mouseEnabled = options.mouse ?? true;
    this.installEvents();
  }

  get width(): number {
    return this.renderer.width;
  }
  get height(): number {
    return this.renderer.height;
  }

  capabilities(): TerminalCapabilities {
    return {
      width: this.width,
      height: this.height,
      colorMode: this.colorMode,
      unicode: process.env.NO_UNICODE !== "1",
      motion: true,
      mouse: this.mouseEnabled,
      trueColor: this.colorMode === "truecolor",
    };
  }

  setRoot(root: TerminalRoot): void {
    if (!this.rootRenderable) this.rootRenderable = this.renderer.root;
    this.roots.set(root, { renderable: this.rootRenderable });
  }

  private installEvents(): void {
    const onResize = (w: number, h: number) => {
      for (const listener of [...this.resizeListeners]) listener(w, h);
    };
    const onKey = (event: KeyEvent) => {
      const wrapped: KeyEventLike = {
        name: event.name,
        ctrl: event.ctrl,
        meta: event.meta,
        alt: (event as { option?: boolean }).option ?? false,
        composing:
          (event as unknown as { composing?: unknown }).composing === true,
        shift: event.shift,
        sequence: event.sequence,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      };
      for (const listener of [...this.keyListeners]) {
        if (event.propagationStopped) break;
        listener(wrapped);
      }
    };
    this.renderer.on("resize", onResize);
    this.renderer.keyInput.on("keypress", onKey);
    this.unsubscribeResize = () => this.renderer.off("resize", onResize);
    this.unsubscribeKey = () => this.renderer.keyInput.off("keypress", onKey);
  }

  private state(node: TerminalNode): NodeState {
    const state = this.states.get(node);
    if (!state) throw new Error("Unknown terminal node");
    return state;
  }

  private makeTextNode(value: string): TextNodeRenderable {
    return TextNodeRenderable.fromString(sanitizeTerminalText(value));
  }

  createElement(node: TerminalElement, tag: string): unknown {
    const ctx = this.renderer as unknown as RenderContext;
    const state: NodeState = { node, ctx, handlers: {}, attrs: 0 };
    this.states.set(node, state);
    if (tag === "$anchor") {
      const anchor = new InvisibleAnchor(ctx);
      state.main = anchor;
      return anchor;
    }
    let main: Renderable;
    switch (tag) {
      case "box":
      case "row":
      case "column":
      case "stack":
      case "screen":
      case "center":
      case "spacer":
      case "divider":
      case "overlay":
      case "modal":
      case "drawer":
        main = new BoxRenderable(ctx, {});
        if (tag === "row") (main as BoxRenderable).flexDirection = "row";
        if (tag === "column" || tag === "screen")
          (main as BoxRenderable).flexDirection = "column";
        if (
          tag === "stack" ||
          tag === "overlay" ||
          tag === "modal" ||
          tag === "drawer"
        ) {
          main.position = "absolute";
        }
        if (tag === "screen") {
          (main as BoxRenderable).width = "100%";
          (main as BoxRenderable).height = "100%";
        }
        if (tag === "spacer") {
          (main as BoxRenderable).flexGrow = 1;
        }
        if (tag === "divider") {
          (main as BoxRenderable).width = "100%";
          (main as BoxRenderable).height = 1;
          (main as BoxRenderable).backgroundColor = "#45475a";
        }
        break;
      case "text":
      case "span":
      case "label":
      case "header":
      case "footer":
      case "strong":
      case "em":
      case "b":
      case "i":
      case "u":
      case "small":
      case "mark":
        main = new TextRenderable(ctx, { content: "" });
        break;
      case "input":
        main = new InputRenderable(ctx, { value: "" });
        break;
      case "textarea":
        main = new TextareaRenderable(ctx, {});
        break;
      case "password":
        main = new InputRenderable(ctx, { value: "" });
        break;
      case "select":
      case "list":
      case "tree":
        main = new SelectRenderable(ctx, { options: [] });
        break;
      case "tabs":
        main = new TabSelectRenderable(ctx, { options: [] });
        break;
      case "slider": {
        const onChange = (value: number) => {
          if (state.suppressNative) return;
          state.rawValue = String(value);
          state.handlers.onInput?.(value);
          state.handlers.onChange?.(value);
        };
        state.sliderOnChange = onChange;
        main = new SliderRenderable(ctx, {
          orientation: "horizontal",
          onChange,
        });
        break;
      }
      case "scrollbox":
      case "scroll":
        main = new ScrollBoxRenderable(ctx, {});
        break;
      case "markdown":
        main = new TextRenderable(ctx, { content: "" });
        break;
      case "code":
        main = new TextRenderable(ctx, { content: "" });
        break;
      case "diff":
        main = new DiffRenderable(ctx, { diff: "" });
        break;
      case "ascii":
      case "asciifont":
        main = new ASCIIFontRenderable(ctx, { text: "" });
        break;
      case "framebuffer":
        main = new FrameBufferRenderable(ctx, { width: 1, height: 1 });
        break;
      case "image":
        main = new ImageRenderable(ctx, {});
        break;
      default:
        main = new BoxRenderable(ctx, {});
        break;
    }
    state.main = main;
    if (!(main instanceof TextRenderable)) this.bindOnce(state);
    return main;
  }

  private bindOnce(state: NodeState): void {
    if (state.eventsBound || !state.main) return;
    state.eventsBound = true;
    const main = state.main;
    const call = (name: string, ...args: unknown[]) =>
      state.handlers[name]?.(...args);
    // SliderRenderable installs its own mouse/drag handling in its
    // constructor and exposes no readable handler to chain to, so leave
    // its mouse handlers untouched; onChange is delivered via the
    // constructor closure instead.
    if (!(main instanceof SliderRenderable)) {
      main.onMouseDown = (event: MouseEvent) => call("onMouseDown", event);
      main.onMouseUp = (event: MouseEvent) => call("onMouseUp", event);
      main.onMouseMove = (event: MouseEvent) => call("onMouseMove", event);
    }
    main.onMouseOver = (event: MouseEvent) => {
      call("onMouseOver", event);
      call("onMouseEnter", event);
    };
    main.onMouseOut = (event: MouseEvent) => {
      call("onMouseOut", event);
      call("onMouseLeave", event);
    };
    main.onMouseScroll = (event: MouseEvent) => call("onMouseScroll", event);
    main.onKeyDown = (event: KeyEvent) => {
      call("onKeyDown", event);
    };
    main.onPaste = (event: unknown) => call("onPaste", event);
    if (main instanceof InputRenderable) {
      main.on(InputRenderableEvents.INPUT, (value: string) => {
        if (state.suppressNative) return;
        state.rawValue = value;
        call("onInput", value);
        call("onChange", value);
      });
      main.on(InputRenderableEvents.ENTER, (value: string) =>
        call("onSubmit", value),
      );
      main.on(InputRenderableEvents.CHANGE, (value: string) => {
        /* commit only; avoid duplicate onChange */ void value;
      });
    } else if (main instanceof TextareaRenderable) {
      main.onContentChange = () => {
        if (state.suppressNative) return;
        const value = main.plainText;
        state.rawValue = value;
        call("onInput", value);
        call("onChange", value);
      };
      main.onSubmit = () => {
        if (!state.suppressNative) call("onSubmit", main.plainText);
      };
    } else if (main instanceof SelectRenderable) {
      main.on("selectionChanged", (index: number, option: unknown) => {
        if (state.suppressNative) return;
        call(
          "onChange",
          option ?? main.getSelectedOption?.(),
          index ?? main.getSelectedIndex?.(),
        );
      });
      main.on("itemSelected", (index: number, option: unknown) => {
        if (state.suppressNative) return;
        const opt = option ?? main.getSelectedOption?.();
        const idx =
          typeof index === "number" ? index : main.getSelectedIndex?.();
        call("onSelect", opt, idx);
        call("onSubmit", opt, idx);
      });
    } else if (main instanceof TabSelectRenderable) {
      main.on("selectionChanged", (index: number, option: unknown) => {
        if (state.suppressNative) return;
        call(
          "onChange",
          option ?? main.getSelectedOption?.(),
          index ?? main.getSelectedIndex?.(),
        );
      });
      main.on("itemSelected", (index: number, option: unknown) => {
        if (state.suppressNative) return;
        const opt = option ?? main.getSelectedOption?.();
        const idx =
          typeof index === "number" ? index : main.getSelectedIndex?.();
        call("onSelect", opt, idx);
        call("onSubmit", opt, idx);
      });
    }
    const onFocus = () => call("onFocus");
    const onBlur = () => call("onBlur");
    main.on("focused", onFocus);
    main.on("blurred", onBlur);
  }

  createText(node: TerminalText): unknown {
    const state: NodeState = {
      node,
      ctx: this.renderer as unknown as RenderContext,
      handlers: {},
      attrs: 0,
    };
    this.states.set(node, state);
    return state;
  }

  createAnchor(node: TerminalNode): unknown {
    const state: NodeState = {
      node,
      ctx: this.renderer as unknown as RenderContext,
      main: new InvisibleAnchor(this.renderer as unknown as RenderContext),
      handlers: {},
      attrs: 0,
    };
    this.states.set(node, state);
    return state.main;
  }

  private rootOf(parent: TerminalNode | TerminalRoot): Attachment {
    if ((parent as TerminalRoot).kind === "root") {
      return this.rootRenderable ?? this.renderer.root;
    }
    const state = this.state(parent as TerminalNode);
    if (state.activeAttachment) return state.activeAttachment;
    if (state.main) return state.main;
    if (state.textNode) return state.textNode;
    throw new Error("Node has no renderable attachment");
  }

  private beforeAttachment(
    before: TerminalNode | null,
  ): Attachment | undefined {
    if (!before) return undefined;
    const state = this.states.get(before);
    if (!state) throw new Error("Anchor does not belong to the backend");
    return (
      state.attachedChild ??
      state.activeAttachment ??
      state.main ??
      state.textNode
    );
  }

  private detach(state: NodeState): void {
    const target = state.attachedTo;
    const child = state.attachedChild;
    state.attachedTo = undefined;
    state.attachedChild = undefined;
    state.attachedParent = undefined;
    state.activeAttachment = undefined;
    if (!target || !child) return;
    try {
      if (
        target instanceof TextNodeRenderable ||
        target instanceof TextRenderable
      ) {
        target.remove(child as TextNodeRenderable);
      } else {
        (target as Renderable).remove(child as Renderable);
      }
    } catch {
      /* already detached */
    }
  }

  insert(
    parent: TerminalNode | TerminalRoot,
    node: TerminalNode,
    before: TerminalNode | null,
  ): void {
    const parentAttachment = this.rootOf(parent);
    const beforeChild = this.beforeAttachment(before);
    const state = this.state(node);
    if (node.kind === "text") {
      this.attachText(state, parent, parentAttachment, beforeChild);
      return;
    }
    if (node.kind === "anchor") {
      this.detach(state);
      if (
        parentAttachment instanceof TextNodeRenderable ||
        parentAttachment instanceof TextRenderable
      ) {
        const anchorNode = state.textNode ?? this.makeTextNode("");
        state.textNode = anchorNode;
        insertAttachment(parentAttachment, anchorNode, beforeChild);
        state.attachedTo = parentAttachment;
        state.attachedChild = anchorNode;
        state.activeAttachment = anchorNode;
      } else {
        insertAttachment(parentAttachment, state.main!, beforeChild);
        state.attachedTo = parentAttachment;
        state.attachedChild = state.main;
        state.activeAttachment = state.main;
      }
      state.attachedParent = parent;
      return;
    }
    this.detach(state);
    const parentIsTextual =
      parentAttachment instanceof TextNodeRenderable ||
      parentAttachment instanceof TextRenderable;
    if (parentIsTextual) {
      let textNode = state.textNode;
      if (!textNode) {
        // Reuse the TextRenderable's root node so children inserted before
        // this element was attached to a textual parent are preserved.
        textNode =
          state.main instanceof TextRenderable
            ? (state.main as TextRenderable).textNode
            : new TextNodeRenderable({});
        state.textNode = textNode;
        if (state.main instanceof TextRenderable)
          propagateNestedRootRender(textNode);
        this.applyTextStyle(textNode, state, {});
      }
      insertAttachment(parentAttachment, textNode, beforeChild);
      state.attachedTo = parentAttachment;
      state.attachedChild = textNode;
      state.activeAttachment = textNode;
      state.attachedParent = parent;
      return;
    }
    const attachment = state.main;
    if (!attachment) throw new Error(`No renderable for <${node.tag}>`);
    insertAttachment(parentAttachment, attachment, beforeChild);
    state.attachedTo = parentAttachment;
    state.attachedChild = attachment;
    state.activeAttachment = attachment;
    state.attachedParent = parent;
  }

  private attachText(
    state: NodeState,
    parent: TerminalNode | TerminalRoot,
    parentAttachment: Attachment,
    before?: Attachment,
  ): void {
    this.detach(state);
    const parentIsTextual =
      parentAttachment instanceof TextNodeRenderable ||
      parentAttachment instanceof TextRenderable;
    const initial = state.node.kind === "text" ? state.node.value : "";
    if (parentIsTextual) {
      if (!state.textNode) state.textNode = this.makeTextNode(initial);
      insertAttachment(parentAttachment, state.textNode, before);
      state.attachedTo = parentAttachment;
      state.attachedChild = state.textNode;
      state.activeAttachment = state.textNode;
    } else {
      let main = state.main;
      if (!main) {
        main = new TextRenderable(state.ctx, { content: "" });
        state.main = main;
        // Do not bind mouse handlers here via bindOnce semantics duplication;
        // setText text nodes are not interactive by themselves.
      }
      if (!state.textNode) state.textNode = this.makeTextNode(initial);
      // Ensure the text node's content lives under main's root, not via .content
      // (setting .content flips _hasManualStyledText and breaks styled children).
      if (state.textNode.parent !== (main as TextRenderable).textNode) {
        try {
          (main as TextRenderable).add(state.textNode);
        } catch {
          /* already added */
        }
      }
      insertAttachment(parentAttachment, main, before);
      state.attachedTo = parentAttachment;
      state.attachedChild = main;
      state.activeAttachment = state.textNode;
    }
    state.attachedParent = parent;
  }

  remove(parent: TerminalNode | TerminalRoot, node: TerminalNode): void {
    const state = this.state(node);
    if (state.attachedParent && state.attachedParent !== parent)
      throw new Error("Node is not attached to the given parent");
    this.detach(state);
  }

  setText(node: TerminalText, value?: string): void {
    const state = this.state(node);
    const next = sanitizeTerminalText(value ?? node.value);
    if (state.textNode) updateTextNode(state.textNode, next);
    else if (state.main instanceof TextRenderable) {
      updateTextNode(state.main.textNode, next);
    }
  }

  setElementText(node: TerminalElement, value: string): void {
    const state = this.state(node);
    const clean = sanitizeTerminalText(value);
    if (state.main instanceof TextRenderable) {
      updateTextNode(state.main.textNode, clean);
    } else if (state.textNode) {
      updateTextNode(state.textNode, clean);
    }
  }

  patch(
    node: TerminalNode,
    name: string,
    _previous: unknown,
    next: unknown,
  ): void {
    const state = this.state(node);
    if (node.kind === "text" || node.kind === "anchor") return;
    const handlers = [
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
    ];
    if (handlers.includes(name)) {
      if (typeof next === "function") this.bindOnce(state);
      state.handlers[name] =
        typeof next === "function" ? (next as Handler) : undefined;
      if (
        (name === "onPress" ||
          name === "onClick" ||
          name === "onMouseDown" ||
          name === "onMouseUp" ||
          name === "onKeyDown") &&
        next !== undefined
      ) {
        const main = state.main;
        if (main && "focusable" in main) rec(main).focusable = true;
      }
      return;
    }
    if (
      name === "ref" ||
      name === "onRemove" ||
      name === "onMount" ||
      name === "hover" ||
      name === "focus" ||
      name === "pressed" ||
      name === "active" ||
      name === "animate" ||
      name === "transition" ||
      name === "enter" ||
      name === "exit" ||
      name === "variant" ||
      name === "class" ||
      name === "className" ||
      name === "key" ||
      name === "children" ||
      name === "id" ||
      name === "group" ||
      name === "order" ||
      name === "autoFocus"
    )
      return;
    if (!state.main && state.textNode) {
      this.patchTextNode(state, name, next);
      return;
    }
    const main = state.main;
    if (!main) return;
    if (name === "link" && main instanceof TextRenderable) {
      main.textNode.link = typeof next === "string" ? { url: next } : undefined;
      return;
    }
    if (
      name === "value" ||
      name === "initialValue" ||
      name === "content" ||
      name === "text" ||
      name === "source" ||
      name === "code"
    ) {
      const text = sanitizeTerminalText(next == null ? "" : String(next));
      if (main instanceof InputRenderable) {
        if (main.value !== text) {
          state.suppressNative = true;
          try {
            main.value = text;
          } finally {
            state.suppressNative = false;
          }
        }
        state.rawValue = text;
        return;
      }
      if (main instanceof TextareaRenderable) {
        if (main.plainText !== text) {
          state.suppressNative = true;
          try {
            main.setText(text);
          } finally {
            state.suppressNative = false;
          }
        }
        state.rawValue = text;
        return;
      }
      if (main instanceof TextRenderable) {
        // Avoid .content after styled children exist; use root children.
        const root = main.textNode;
        if (
          root.children.length > 1 ||
          (root.children.length === 1 && typeof root.children[0] !== "string")
        ) {
          const current = root.children
            .map((c) => (typeof c === "string" ? c : ""))
            .join("");
          if (current === text) return;
        }
        updateTextNode(root, text);
        return;
      }
      if (main instanceof SelectRenderable) {
        const index = Number(next) || 0;
        state.suppressNative = true;
        try {
          main.setSelectedIndex(
            clampIndex(
              index,
              (main as unknown as { _options?: unknown[] })._options?.length ??
                0,
            ),
          );
        } catch {
          main.selectedIndex = index;
        } finally {
          state.suppressNative = false;
        }
        return;
      }
      if (main instanceof TabSelectRenderable) {
        const index = Number(next) || 0;
        state.suppressNative = true;
        try {
          rec(main).selectedIndex = index;
        } finally {
          state.suppressNative = false;
        }
        return;
      }
      if (main instanceof SliderRenderable) {
        const num = Number(next) || 0;
        if (main.value !== num) {
          state.suppressNative = true;
          try {
            main.value = num;
          } finally {
            state.suppressNative = false;
          }
        }
        return;
      }
      if (main instanceof ASCIIFontRenderable) {
        main.text = text;
        return;
      }
      if (main instanceof DiffRenderable) {
        if (main.diff !== text) main.diff = text;
        return;
      }
      if (main instanceof ImageRenderable) {
        rec(main).source = next;
        return;
      }
      return;
    }
    if (
      name === "options" &&
      (main instanceof SelectRenderable || main instanceof TabSelectRenderable)
    ) {
      const options = Array.isArray(next) ? next.map(normalizeOption) : [];
      state.suppressNative = true;
      try {
        if (main instanceof SelectRenderable) main.options = options;
        else main.options = options;
      } finally {
        state.suppressNative = false;
      }
      return;
    }
    if (
      name === "selectedIndex" &&
      (main instanceof SelectRenderable || main instanceof TabSelectRenderable)
    ) {
      const index = Number(next) || 0;
      state.suppressNative = true;
      try {
        main.setSelectedIndex(index);
      } finally {
        state.suppressNative = false;
      }
      return;
    }
    if (name === "placeholder" && "placeholder" in main) {
      rec(main).placeholder = next == null ? "" : String(next);
      return;
    }
    if (name === "password" && main instanceof InputRenderable) {
      // Masking is a component-level concern; do not fabricate a native flag.
      return;
    }
    if (name === "focusable" && "focusable" in main) {
      rec(main).focusable = next === true;
      return;
    }
    if (name === "disabled") {
      if (
        main instanceof InputRenderable ||
        main instanceof TextareaRenderable
      ) {
        const value = next === true;
        rec(main).focusable = !value;
        if (value) main.blur();
      }
      return;
    }
    if (name === "diff" && main instanceof DiffRenderable) {
      main.diff = next == null ? "" : String(next);
      return;
    }
    if (name === "fit" && main instanceof ImageRenderable) {
      rec(main).fit = next;
      return;
    }
    if (name === "onLoad" && main instanceof ImageRenderable) {
      rec(main).onLoad = next;
      return;
    }
    if (name === "onError" && main instanceof ImageRenderable) {
      rec(main).onError = next;
      return;
    }
    if (
      name === "bold" ||
      name === "dim" ||
      name === "italic" ||
      name === "underline" ||
      name === "strikethrough" ||
      name === "blink" ||
      name === "inverse" ||
      name === "hidden"
    ) {
      this.patchAttribute(state, name, next);
      return;
    }
    if (
      name === "color" ||
      name === "fg" ||
      name === "bg" ||
      name === "backgroundColor" ||
      name === "borderColor" ||
      name === "focusedBorderColor"
    ) {
      this.applyStyleValue(state, main, name, next);
      return;
    }
    if (name === "border") {
      this.applyBorder(state, main, next);
      return;
    }
    if (
      name === "opacity" ||
      name === "translateX" ||
      name === "translateY" ||
      name === "zIndex" ||
      name === "visible"
    ) {
      const value = next === undefined ? DEFAULT_RESET[name] : next;
      try {
        rec(main)[name] = value;
      } catch {
        /* unsupported */
      }
      return;
    }
    if (LAYOUT_KEYS.has(name) || name === "width" || name === "height") {
      applyLayout(state, main, name, next);
      return;
    }
    if (name in main) {
      try {
        rec(main)[name] = next;
        return;
      } catch {
        /* fall through */
      }
    }
  }

  private patchAttribute(state: NodeState, name: string, next: unknown) {
    const bits: Record<string, number> = {
      bold: TextAttributes.BOLD,
      dim: TextAttributes.DIM,
      italic: TextAttributes.ITALIC,
      underline: TextAttributes.UNDERLINE,
      strikethrough: TextAttributes.STRIKETHROUGH,
      blink: TextAttributes.BLINK,
      inverse: TextAttributes.INVERSE,
      hidden: TextAttributes.HIDDEN,
    };
    const bit = bits[name] ?? 0;
    const enabled = next === true || (next != null && next !== false);
    if (enabled) state.attrs |= bit;
    else state.attrs &= ~bit;
    if (state.main instanceof TextRenderable)
      rec(state.main).attributes = state.attrs;
    if (state.textNode) state.textNode.attributes = state.attrs;
    else if (state.activeAttachment instanceof TextNodeRenderable)
      state.activeAttachment.attributes = state.attrs;
  }

  private applyStyleValue(
    state: NodeState,
    main: Renderable,
    name: string,
    next: unknown,
  ) {
    let value: unknown = next;
    if (typeof value === "string")
      value = normalizeColor(value, this.colorMode) ?? value;
    if (value === undefined) value = DEFAULT_RESET[name];
    // Inline representation: style the TextNode.
    if (
      state.activeAttachment instanceof TextNodeRenderable &&
      !(main instanceof TextRenderable && state.attachedChild === main)
    ) {
      const tn = state.activeAttachment;
      if (name === "color" || name === "fg")
        tn.fg = (value as never) || undefined;
      else if (name === "bg" || name === "backgroundColor")
        tn.bg = (value as never) || undefined;
      if (
        name === "color" ||
        name === "fg" ||
        name === "bg" ||
        name === "backgroundColor"
      ) {
        // Still fall through for TextRenderable main when it is the attached child.
        if (state.attachedChild !== main) return;
      }
    }
    if (state.textNode && !(main instanceof TextRenderable)) {
      if (name === "color" || name === "fg")
        state.textNode.fg = (value as never) || undefined;
      else if (name === "bg" || name === "backgroundColor")
        state.textNode.bg = (value as never) || undefined;
      return;
    }
    if (
      !(main instanceof TextRenderable) &&
      (name === "color" || name === "fg")
    ) {
      if (
        main instanceof InputRenderable ||
        main instanceof TextareaRenderable
      ) {
        try {
          rec(main).textColor = value;
        } catch {
          /* unsupported */
        }
      } else if (
        main instanceof SelectRenderable ||
        main instanceof TabSelectRenderable
      ) {
        try {
          rec(main).textColor = value;
        } catch {
          /* unsupported */
        }
      } else if (main instanceof BoxRenderable) {
        try {
          main.borderColor = value as never;
        } catch {
          /* unsupported */
        }
      }
      return;
    }
    try {
      if (name === "color" || name === "fg") rec(main).fg = value;
      else if (name === "bg") rec(main).bg = value;
      else if (name === "backgroundColor" && main instanceof TextRenderable)
        rec(main).bg = value;
      else rec(main)[name] = value;
    } catch {
      /* ignore unsupported defaults */
    }
  }

  private applyBorder(state: NodeState, main: Renderable, next: unknown) {
    void state;
    if (!(main instanceof BoxRenderable)) return;
    if (Array.isArray(next)) {
      rec(main).border = next;
      if (rec(main).borderStyle === "none") main.borderStyle = "single";
      return;
    }
    if (next === true) {
      main.border = true;
      main.borderStyle = "single";
    } else if (typeof next === "string" && next !== "none") {
      const style =
        next === "bold" ? "heavy" : next === "round" ? "rounded" : next;
      try {
        rec(main).borderStyle = style;
        main.border = true;
      } catch {
        main.borderStyle = "single";
        main.border = true;
      }
    } else {
      main.border = false;
    }
  }

  private patchTextNode(state: NodeState, name: string, next: unknown) {
    const node = state.textNode!;
    if (name === "color" || name === "fg") {
      node.fg =
        typeof next === "string"
          ? (normalizeColor(next, this.colorMode) ?? next)
          : undefined;
      return;
    }
    if (name === "bg" || name === "backgroundColor") {
      node.bg =
        typeof next === "string"
          ? (normalizeColor(next, this.colorMode) ?? next)
          : undefined;
      return;
    }
    if (
      [
        "bold",
        "dim",
        "italic",
        "underline",
        "strikethrough",
        "blink",
        "inverse",
        "hidden",
      ].includes(name)
    ) {
      this.patchAttribute(state, name, next);
    }
  }

  private applyTextStyle(
    textNode: TextNodeRenderable,
    state: NodeState,
    props: { fg?: unknown; bg?: unknown },
  ) {
    if (props.fg !== undefined) textNode.fg = props.fg as never;
    if (props.bg !== undefined) textNode.bg = props.bg as never;
    if (state.attrs !== 0) textNode.attributes = state.attrs;
  }

  dispose(node: TerminalNode): void {
    const state = this.states.get(node);
    if (!state) return;
    this.detach(state);
    try {
      if (state.textNode && state.textNode !== state.attachedChild) {
        try {
          state.textNode.clear();
        } catch {
          /* ignore */
        }
      }
      if (state.main) state.main.destroyRecursively?.();
      else if (state.textNode) state.textNode.clear();
    } catch {
      /* already destroyed */
    }
    this.states.delete(node);
  }

  focus(node: TerminalElement): void {
    const main = this.states.get(node)?.main;
    if (main && "focus" in main) main.focus();
  }

  blur(node: TerminalElement): void {
    const main = this.states.get(node)?.main;
    if (main && "blur" in main) main.blur();
  }

  onResize(listener: (width: number, height: number) => void): () => void {
    this.resizeListeners.add(listener);
    return () => {
      this.resizeListeners.delete(listener);
    };
  }

  onKey(listener: (event: KeyEventLike) => void): () => void {
    this.keyListeners.add(listener);
    return () => {
      this.keyListeners.delete(listener);
    };
  }

  onFrame(
    callback: (deltaMs: number) => void,
    active: () => boolean,
    fps = 60,
  ): () => void {
    // Single guarded subscription: the motion engine creates a new one via
    // its frame source whenever work starts, and calls stop() when idle.
    // The tick registration itself does not keep the renderer live; only
    // requestLive() below does, and only while `active()` is true.
    let stopped = false;
    let live = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      unsubscribe?.();
      if (live) {
        live = false;
        try {
          this.renderer.dropLive();
        } catch {
          /* ignore */
        }
      }
      this.stopFrameSources.delete(stop);
    };
    const unsubscribe = this.renderer.onAnimationTick(fps, (deltaTime) => {
      if (stopped) return;
      if (!active()) {
        stop();
        return;
      }
      if (!live) {
        live = true;
        try {
          this.renderer.requestLive();
        } catch {
          /* ignore */
        }
      }
      callback(deltaTime);
    });
    if (active()) {
      live = true;
      try {
        this.renderer.requestLive();
      } catch {
        /* ignore */
      }
    }
    this.stopFrameSources.add(stop);
    return stop;
  }

  requestRender(): void {
    this.renderer.requestRender();
  }

  capture(): string {
    return rendererExtras(this.renderer).captureCharFrame?.() ?? "";
  }

  snapshot(): unknown {
    return rendererExtras(this.renderer).captureSpans?.();
  }

  private startedFlag = false;

  /** True once start() has been called (live terminal), false for headless test renderers. */
  get started(): boolean {
    return this.startedFlag;
  }

  start(): void {
    this.startedFlag = true;
    // On-demand rendering avoids a permanent targetFps loop; animations
    // request a live loop through onFrame().
    this.renderer.requestRender();
  }

  async flush(): Promise<void> {
    const flush = rendererExtras(this.renderer).flush;
    if (typeof flush === "function") await flush();
  }

  getRenderable(node: TerminalNode): Renderable | undefined {
    const state = this.states.get(node);
    return state?.main;
  }

  beep(): void {
    try {
      rendererExtras(this.renderer).stdout?.write?.("\x07");
    } catch {
      /* ignore */
    }
  }

  copy(text: string): boolean {
    try {
      if (typeof rendererExtras(this.renderer).copyToClipboard === "function") {
        void rendererExtras(this.renderer).copyToClipboard?.(text);
        return true;
      }
      if (
        typeof rendererExtras(this.renderer).copyToOSClipboard === "function"
      ) {
        void rendererExtras(this.renderer).copyToOSClipboard?.(text);
        return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const stop of [...this.stopFrameSources]) stop();
    this.stopFrameSources.clear();
    this.unsubscribeResize?.();
    this.unsubscribeKey?.();
    this.resizeListeners.clear();
    this.keyListeners.clear();
    // The test harness owns its headless renderer.
    if (this.startedFlag && !this.renderer.isDestroyed) this.renderer.destroy();
  }
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return 0;
  if (length <= 0) return 0;
  return Math.min(Math.max(0, Math.round(index)), length - 1);
}

function normalizeOption(option: unknown): SelectOption & TabSelectOption {
  if (typeof option === "string")
    return { name: option, description: "", value: option };
  const value = option && typeof option === "object" ? rec(option) : {};
  return {
    name: String(value.name ?? value.label ?? value.value ?? ""),
    description: String(value.description ?? ""),
    value: value.value ?? value.name ?? value.label,
  };
}

function applyLayout(
  state: NodeState,
  main: Renderable,
  name: string,
  next: unknown,
) {
  void state;
  if (next === undefined) {
    try {
      if (name === "width" || name === "height") rec(main)[name] = "auto";
      else if (name === "overflow") rec(main).overflow = "visible";
      else if (name === "visible") rec(main).visible = true;
      else if (name === "flexGrow") rec(main).flexGrow = 0;
      else if (name === "flexShrink") rec(main).flexShrink = 1;
    } catch {
      /* ignore */
    }
    return;
  }
  try {
    rec(main)[name] = next;
  } catch {
    /* unsupported on this renderable type */
  }
}
