import { getValue } from "hydro-js/renderer";
import { h } from "../jsx.js";
import type {
  Child,
  Component,
  ReadableSignal,
  StyleProps,
  TerminalElement,
  LooseProps,
} from "../types.js";
import { registerDisposable } from "../renderer/lifecycle.js";
import type { TransitionEffect } from "../motion/types.js";
import { presenceVisibility } from "../motion/presence.js";
import {
  createTransitionPlayback,
  fade,
  slide,
} from "../motion/transitions.js";
import { childArgs, getApp, isSignalLike, tryWriteSignal } from "./helpers.js";
import { registerComponent } from "./registry.js";
import { Button } from "./inputs.js";

export interface AppShellProps extends LooseProps {
  header?: Child | Child[];
  footer?: Child | Child[];
  sidebar?: Child | Child[];
  children?: Child | Child[];
  title?: string;
  width?: number | string;
  height?: number | string;
  border?: StyleProps["border"];
  showBorder?: boolean;
}

/** Top-level application frame with optional header, sidebar, body and footer. */
export const AppShell: Component<AppShellProps> = (props) => {
  const {
    header,
    footer,
    sidebar,
    children,
    title,
    showBorder = false,
    border,
    ...rest
  } = props;
  const headerNode =
    header !== undefined
      ? childArgs(header)
      : title
        ? [h(Header, { title })]
        : [];
  const footerNode = footer !== undefined ? childArgs(footer) : [];
  const sidebarNode = sidebar !== undefined ? childArgs(sidebar) : [];
  const body = childArgs(children);
  return h(
    "box",
    {
      flexDirection: "column",
      width: "100%",
      height: "100%",
      flexGrow: 1,
      // Opaque root background: vacated cells repaint instead of leaving
      // ghost borders from removed subtrees in the retained scene.
      backgroundColor: "background",
      ...(showBorder
        ? { border: border ?? "rounded" }
        : border
          ? { border }
          : {}),
      ...rest,
    },
    ...headerNode,
    h(
      "box",
      {
        flexDirection: "row",
        flexGrow: 1,
        minHeight: 0,
        overflow: "hidden",
        backgroundColor: "background",
      },
      ...(sidebarNode.length > 0
        ? [
            h(
              "box",
              {
                flexDirection: "column",
                flexShrink: 0,
                overflow: "hidden",
                backgroundColor: "background",
              },
              ...sidebarNode,
            ),
          ]
        : []),
      h(
        "box",
        {
          flexDirection: "column",
          flexGrow: 1,
          minWidth: 0,
          minHeight: 0,
          overflow: "hidden",
          backgroundColor: "background",
        },
        ...body,
      ),
    ),
    ...footerNode,
  );
};

export interface HeaderProps extends LooseProps {
  title?: string | Child;
  subtitle?: string;
  right?: Child | Child[];
  children?: Child | Child[];
}

export const Header: Component<HeaderProps> = (props) => {
  const { title, subtitle, right, children, ...rest } = props;
  return h(
    "box",
    {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingX: 1,
      height: 1,
      flexShrink: 0,
      ...rest,
    },
    h(
      "box",
      { flexDirection: "row", gap: 1 },
      ...(title !== undefined
        ? [h("text", { bold: true, color: "primary" }, title)]
        : []),
      ...(subtitle ? [h("text", { color: "muted" }, subtitle)] : []),
      ...childArgs(children),
    ),
    ...(right !== undefined ? childArgs(right) : []),
  );
};

export interface FooterProps extends LooseProps {
  children?: Child | Child[];
  text?: string;
  hints?: string[];
}

export const Footer: Component<FooterProps> = (props) => {
  const { children, text, hints, ...rest } = props;
  const content =
    children !== undefined
      ? childArgs(children)
      : [
          h(
            "text",
            { color: "muted" },
            text ?? (hints ? hints.join("  ") : ""),
          ),
        ];
  return h(
    "box",
    {
      flexDirection: "row",
      alignItems: "center",
      paddingX: 1,
      height: 1,
      flexShrink: 0,
      ...rest,
    },
    ...content,
  );
};

export interface SidebarItem {
  label?: string;
  name?: string;
  id?: string | number;
  icon?: string;
  value?: unknown;
  disabled?: boolean;
}

export interface SidebarProps extends LooseProps {
  items?: (SidebarItem | string)[];
  title?: string;
  selected?: number | string | unknown | ReadableSignal<unknown>;
  onSelect?: (item: SidebarItem | string, index: number) => void;
  width?: number;
  footer?: Child | Child[];
}

export const Sidebar: Component<SidebarProps> = (props) => {
  const app = getApp();
  const {
    items = [],
    title,
    selected = 0,
    onSelect,
    width = 24,
    footer,
    border,
    ...rest
  } = props;
  const normalized = items.map((item) =>
    typeof item === "string" ? { label: item, id: item } : item,
  );
  const selectedSource = isSignalLike(selected)
    ? selected
    : app.reactive(selected);
  const rowRefs: (TerminalElement | undefined)[] = [];
  const firstEnabledIndex = normalized.findIndex((item) => !item.disabled);
  const selectAndFocus = (target: number) => {
    const item = normalized[target];
    if (!item || item.disabled) return;
    onSelect?.(item, target);
    const node = rowRefs[target];
    if (node) app.focusManager.focusNode(node);
  };
  // Arrows move from the row that has focus (Tab can desync focus from
  // selection; selection then follows on the next arrow press).
  const moveSelectionFrom = (fromIndex: number, delta: number) => {
    let target = fromIndex;
    for (let i = 0; i < normalized.length; i++) {
      target += delta;
      if (target < 0 || target >= normalized.length) return; // clamp, no wrap
      if (!normalized[target]?.disabled) break;
    }
    if (target !== fromIndex) selectAndFocus(target);
  };
  const rows = normalized.map((item, index) => {
    const itemId = item.id ?? item.value ?? index;
    const matches = (current: unknown) =>
      Object.is(current, itemId) ||
      Object.is(current, index) ||
      Object.is(current, item.label);
    return h(
      "box",
      {
        flexDirection: "row",
        gap: 1,
        paddingX: 1,
        height: 1,
        focusable: true,
        autoFocus: index === firstEnabledIndex,
        focus: { backgroundColor: "surfaceHover" },
        ref: (node: TerminalElement | null) => {
          rowRefs[index] = node ?? undefined;
        },
        onKeyDown: item.disabled
          ? undefined
          : (event: { name?: string; preventDefault?: () => void }) => {
              // Selection follows focus: arrows navigate AND select, like
              // a click does.
              if (event.name === "down") {
                event.preventDefault?.();
                moveSelectionFrom(index, 1);
              } else if (event.name === "up") {
                event.preventDefault?.();
                moveSelectionFrom(index, -1);
              } else if (event.name === "home") {
                event.preventDefault?.();
                if (firstEnabledIndex >= 0) selectAndFocus(firstEnabledIndex);
              } else if (event.name === "end") {
                event.preventDefault?.();
                for (let i = normalized.length - 1; i >= 0; i--) {
                  if (!normalized[i]?.disabled) {
                    selectAndFocus(i);
                    break;
                  }
                }
              }
            },
        onPress: item.disabled ? undefined : () => onSelect?.(item, index),
        disabled: Boolean(item.disabled),
        backgroundColor: app.bind(selectedSource, (current) =>
          matches(current) ? "surfaceHover" : undefined,
        ),
      },
      h(
        "text",
        {
          color: app.bind(selectedSource, (current) =>
            matches(current) ? "primary" : "muted",
          ),
        },
        app.bind(selectedSource, (current) => (matches(current) ? "▸" : " ")),
      ),
      ...(item.icon
        ? [
            h(
              "text",
              {
                color: app.bind(selectedSource, (current) =>
                  matches(current) ? "primary" : "text",
                ),
              },
              item.icon,
            ),
          ]
        : []),
      h(
        "text",
        {
          color: app.bind(selectedSource, (current) =>
            matches(current) ? "primary" : "text",
          ),
          bold: app.bind(selectedSource, (current) => matches(current)),
        },
        item.label ?? item.name ?? "",
      ),
    );
  });
  return h(
    "box",
    {
      flexDirection: "column",
      width,
      flexShrink: 0,
      border: border ?? "rounded",
      borderColor: "border",
      height: "100%",
      ...rest,
    },
    ...(title
      ? [
          h(
            "box",
            { paddingX: 1, height: 1 },
            h("text", { bold: true, color: "primary" }, title),
          ),
        ]
      : []),
    ...rows,
    h("spacer", { flexGrow: 1 }),
    ...(footer !== undefined
      ? [h("box", { paddingX: 1 }, ...childArgs(footer))]
      : []),
  );
};

/** Focus trap + Escape handling shared by Modal and Drawer overlays. */
function useOverlayTrap(
  app: ReturnType<typeof getApp>,
  getRoot: () => TerminalElement | undefined,
  options: { escape: boolean; onClose?: () => void; trapFocus?: boolean },
) {
  const focusManager = app.focusManager;
  let active = false;
  let savedId: string | undefined;
  let unsubscribeEscape: (() => void) | undefined;
  return {
    show() {
      if (active) return;
      active = true;
      savedId = app.focus.current();
      const root = getRoot();
      if (options.trapFocus !== false && root && focusManager) {
        focusManager.setTrap(root);
        // Visibility patches land in Hydro's flush microtask; defer the
        // initial focus so the subtree no longer reads as hidden.
        queueMicrotask(() => {
          if (active) focusManager.focusFirstIn(root);
        });
      }
      if (options.escape && options.onClose) {
        unsubscribeEscape = app.keymap({ escape: () => options.onClose?.() });
      }
    },
    hide() {
      if (!active) return;
      active = false;
      unsubscribeEscape?.();
      unsubscribeEscape = undefined;
      const root = getRoot();
      focusManager?.setTrap(null);
      const currentId = app.focus.current();
      const currentNode =
        currentId && focusManager
          ? focusManager.findNode(currentId)
          : undefined;
      if (
        savedId &&
        focusManager &&
        (!currentNode || (root && focusManager.contains(root, currentNode)))
      ) {
        app.focus.set(savedId);
      }
      savedId = undefined;
    },
  };
}

export interface ModalProps extends LooseProps {
  visible?: boolean | ReadableSignal<boolean>;
  title?: string;
  children?: Child | Child[];
  onClose?: () => void;
  width?: number | `${number}%`;
  height?: number | `${number}%`;
  footer?: Child | Child[];
  enter?: TransitionEffect;
  exit?: TransitionEffect;
  closeOnEscape?: boolean;
}

export const Modal: Component<ModalProps> = (props) => {
  const app = getApp();
  const {
    visible = true,
    title,
    children,
    onClose,
    width = 48,
    height,
    footer,
    enter,
    exit,
    closeOnEscape = true,
    border,
    padding = 1,
    ...rest
  } = props;
  let rootNode: TerminalElement | undefined;
  const trap = useOverlayTrap(app, () => rootNode, {
    escape: closeOnEscape && Boolean(onClose),
    onClose,
  });
  const buildTree = (extra: Record<string, unknown> = {}) =>
    h(
      "box",
      {
        position: "absolute",
        width: "100%",
        height: "100%",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 500,
        ...extra,
      },
      h(
        "box",
        {
          width,
          ...(height !== undefined ? { height } : {}),
          flexDirection: "column",
          border: border ?? "rounded",
          borderColor: "primary",
          backgroundColor: "surface",
          padding,
          ...rest,
        },
        ...(title ? [h("text", { bold: true, color: "primary" }, title)] : []),
        ...childArgs(children),
        ...(footer !== undefined
          ? [
              h(
                "box",
                { flexDirection: "row", justifyContent: "flex-end", gap: 1 },
                ...childArgs(footer),
              ),
            ]
          : []),
      ),
    );
  const enterEffect = enter ?? slide({ from: "top", duration: 160 });
  const exitEffect = exit ?? fade({ duration: 120 });
  if (typeof visible === "boolean") {
    if (!visible) return null;
    return buildTree({
      ref: (node: TerminalElement | null) => {
        rootNode = node ?? undefined;
        if (node) {
          trap.show();
          registerDisposable(node, () => trap.hide());
        }
      },
    });
  }
  const control = presenceVisibility(visible, {
    enter: enterEffect,
    exit: exitEffect,
    onShow: () => trap.show(),
    onHide: () => trap.hide(),
  });
  return buildTree({
    ref: (node: TerminalElement | null) => {
      rootNode = node ?? undefined;
      control.ref(node);
    },
    visible: app.bind(control.visible),
  });
};

export interface DrawerProps extends LooseProps {
  visible?: boolean | ReadableSignal<boolean>;
  side?: "left" | "right" | "top" | "bottom";
  children?: Child | Child[];
  title?: string;
  width?: number;
  height?: number;
  onClose?: () => void;
  enter?: TransitionEffect;
  exit?: TransitionEffect;
}

export const Drawer: Component<DrawerProps> = (props) => {
  const app = getApp();
  const {
    visible = true,
    side = "right",
    children,
    title,
    width = 32,
    height = 100,
    onClose,
    enter,
    exit,
    border,
    ...rest
  } = props;
  let rootNode: TerminalElement | undefined;
  const trap = useOverlayTrap(app, () => rootNode, {
    escape: Boolean(onClose),
    onClose,
  });
  const isHorizontal = side === "left" || side === "right";
  const buildTree = (extra: Record<string, unknown> = {}) =>
    h(
      "box",
      {
        position: "absolute",
        width: "100%",
        height: "100%",
        flexDirection: isHorizontal ? "row" : "column",
        justifyContent:
          side === "left"
            ? "flex-start"
            : side === "right"
              ? "flex-end"
              : side === "top"
                ? "flex-start"
                : "flex-end",
        alignItems: isHorizontal
          ? "stretch"
          : side === "top"
            ? "flex-start"
            : "flex-end",
        zIndex: 400,
        ...extra,
      },
      h(
        "box",
        {
          ...(isHorizontal
            ? { width, height: "100%" }
            : { height, width: "100%" }),
          flexDirection: "column",
          border: border ?? "rounded",
          borderColor: "border",
          backgroundColor: "surface",
          padding: 1,
          ...rest,
        },
        h(
          "box",
          { flexDirection: "row", justifyContent: "space-between", height: 1 },
          ...(title
            ? [h("text", { bold: true, color: "primary" }, title)]
            : [h("box", {})]),
          ...(onClose
            ? [h("text", { color: "muted", onPress: onClose }, "✕")]
            : []),
        ),
        ...childArgs(children),
      ),
    );
  const transitionIn = enter ?? slide({ from: side, duration: 220 });
  const transitionOut = exit ?? fade({ duration: 140 });
  if (typeof visible === "boolean") {
    if (!visible) return null;
    return buildTree({
      ref: (node: TerminalElement | null) => {
        rootNode = node ?? undefined;
        if (node) {
          trap.show();
          registerDisposable(node, () => trap.hide());
        }
      },
    });
  }
  const control = presenceVisibility(visible, {
    enter: transitionIn,
    exit: transitionOut,
    onShow: () => trap.show(),
    onHide: () => trap.hide(),
  });
  return buildTree({
    ref: (node: TerminalElement | null) => {
      rootNode = node ?? undefined;
      control.ref(node);
    },
    visible: app.bind(control.visible),
  });
};

export interface Command {
  id?: string;
  label?: string;
  name?: string;
  title?: string;
  description?: string;
  keywords?: string[];
  action?: () => void;
  run?: () => void;
  disabled?: boolean;
}

export interface CommandPaletteProps extends LooseProps {
  visible?: boolean | ReadableSignal<boolean>;
  open?: boolean | ReadableSignal<boolean>;
  commands?: Command[];
  items?: Command[];
  onClose?: () => void;
  placeholder?: string;
  width?: number;
  maxResults?: number;
}

export const CommandPalette: Component<CommandPaletteProps> = (props) => {
  const app = getApp();
  const {
    visible,
    open,
    commands,
    items,
    onClose,
    placeholder = "Type a command…",
    width = 60,
    maxResults = 8,
    border,
    ...rest
  } = props;
  const all = commands ?? items ?? [];
  const query = app.reactive("");
  const activeIndex = app.reactive(0);
  const matchingCommands = (raw: string) => {
    const needle = raw.toLowerCase();
    return all.filter(
      (command) =>
        !needle ||
        `${command.label ?? command.name ?? command.title ?? ""} ${command.description ?? ""} ${(command.keywords ?? []).join(" ")}`
          .toLowerCase()
          .includes(needle),
    );
  };
  const source = visible ?? open ?? true;
  let paletteInputNode: TerminalElement | undefined;
  const buildTree = (extra: Record<string, unknown> = {}) =>
    h(
      "box",
      {
        position: "absolute",
        width: "100%",
        height: "100%",
        alignItems: "center",
        justifyContent: "flex-start",
        paddingTop: 1,
        zIndex: 700,
        ...extra,
      },
      h(
        "box",
        {
          width,
          maxWidth: "100%",
          flexDirection: "column",
          border: border ?? "rounded",
          borderColor: "primary",
          backgroundColor: "surface",
          padding: 1,
          ...rest,
        },
        h("input", {
          height: 1,
          placeholder,
          ref: (node: TerminalElement | null) => {
            paletteInputNode = node ?? undefined;
          },
          autoFocus: true,
          value: app.bind(query),
          onInput: (value: string) => {
            query(value);
            activeIndex(0);
          },
          onFocus: () => activeIndex(0),
          onSubmit: () => {
            const list = matchingCommands(getValue(query) ?? "").slice(
              0,
              maxResults,
            );
            const at = Math.max(
              0,
              Math.min(list.length - 1, Number(getValue(activeIndex)) || 0),
            );
            const chosen =
              list[at] && !list[at].disabled
                ? list[at]
                : list.find((command) => !command.disabled);
            if (chosen) {
              (chosen.action ?? chosen.run)?.();
              onClose?.();
            }
          },
          onKeyDown: (event: {
            name?: string;
            preventDefault?: () => void;
          }) => {
            if (event.name === "escape") {
              event.preventDefault?.();
              onClose?.();
            } else if (event.name === "down" || event.name === "up") {
              event.preventDefault?.();
              const count = matchingCommands(getValue(query) ?? "").slice(
                0,
                maxResults,
              ).length;
              if (count === 0) return;
              const delta = event.name === "down" ? 1 : -1;
              activeIndex(
                Math.max(
                  0,
                  Math.min(
                    count - 1,
                    (Number(getValue(activeIndex)) || 0) + delta,
                  ),
                ),
              );
            } else if (event.name === "home") {
              event.preventDefault?.();
              activeIndex(0);
            } else if (event.name === "end") {
              event.preventDefault?.();
              const count = matchingCommands(getValue(query) ?? "").slice(
                0,
                maxResults,
              ).length;
              activeIndex(Math.max(0, count - 1));
            }
          },
        }),
        h("divider", { height: 1, backgroundColor: "border" }),
        app.block(query, (q) => {
          const needle = (q ?? "").toLowerCase();
          const matches = all
            .filter(
              (command) =>
                !needle ||
                `${command.label ?? command.name ?? command.title ?? ""} ${command.description ?? ""} ${(command.keywords ?? []).join(" ")}`
                  .toLowerCase()
                  .includes(needle),
            )
            .slice(0, maxResults);
          if (matches.length === 0)
            return h("text", { color: "muted" }, "No matching commands");
          return h(
            "box",
            { flexDirection: "column" },
            ...matches.map((command, index) =>
              h(
                "box",
                {
                  flexDirection: "row",
                  justifyContent: "space-between",
                  paddingX: 1,
                  focusable: !command.disabled,
                  disabled: Boolean(command.disabled),
                  backgroundColor: app.bind(activeIndex, (a) =>
                    Number(a) === index ? "surfaceHover" : undefined,
                  ),
                  onMouseOver: () => activeIndex(index),
                  onPress: () => {
                    (command.action ?? command.run)?.();
                    onClose?.();
                  },
                },
                h(
                  "text",
                  {
                    color: app.bind(activeIndex, (a) =>
                      Number(a) === index ? "primary" : "text",
                    ),
                  },
                  app.bind(activeIndex, (a) =>
                    Number(a) === index ? "▸ " : "  ",
                  ),
                  command.label ?? command.name ?? command.title ?? "",
                ),
                ...(command.description
                  ? [h("text", { color: "muted" }, command.description)]
                  : []),
              ),
            ),
          );
        }),
      ),
    );
  if (typeof source === "boolean") return source ? buildTree() : null;
  const control = presenceVisibility(source, {
    enter: fade({ duration: 120 }),
    exit: fade({ duration: 100 }),
    onShow: () => {
      // autoFocus only fires at mount (while hidden); refocus on open.
      activeIndex(0);
      queueMicrotask(() => {
        if (paletteInputNode) app.focusManager.focusNode(paletteInputNode);
      });
    },
  });
  return buildTree({ ref: control.ref, visible: app.bind(control.visible) });
};

export interface ContextMenuItem {
  label: string;
  action?: () => void;
  onPress?: () => void;
  disabled?: boolean;
  shortcut?: string;
}

export interface ContextMenuProps extends LooseProps {
  items?: ContextMenuItem[];
  x?: number;
  y?: number;
  left?: number;
  top?: number;
  visible?: boolean | ReadableSignal<boolean>;
  width?: number;
  onClose?: () => void;
}

export const ContextMenu: Component<ContextMenuProps> = (props) => {
  const app = getApp();
  const {
    items = [],
    x,
    y,
    left,
    top,
    visible = true,
    width = 24,
    onClose,
    border,
    ref,
    ...rest
  } = props;
  let rootNode: TerminalElement | undefined;
  const trap = useOverlayTrap(app, () => rootNode, {
    escape: Boolean(onClose),
    onClose: () => {
      trap.hide();
      onClose?.();
    },
  });
  const menuHeight =
    items.length + (border === false || border === "none" ? 0 : 2);
  const placement = app.reactive({ left: 0, top: 0, width, maxHeight: 0 });
  let mounted = false;
  const updatePlacement = () => {
    if (!mounted || !rootNode) return;
    const parent = rootNode.parent;
    const rect =
      parent?.kind === "element"
        ? app.focusManager.screenRect(parent)
        : undefined;
    const parentX = rect?.x ?? 0;
    const parentY = rect?.y ?? 0;
    const screenWidth = app.capabilities.width;
    const screenHeight = app.capabilities.height;
    const menuWidth = Math.max(0, Math.min(width, screenWidth));
    placement({
      left:
        Math.max(
          0,
          Math.min(parentX + (left ?? x ?? 0), screenWidth - menuWidth),
        ) - parentX,
      top:
        Math.max(
          0,
          Math.min(
            parentY + (top ?? y ?? 0),
            screenHeight - Math.min(menuHeight, screenHeight),
          ),
        ) - parentY,
      width: menuWidth,
      maxHeight: screenHeight,
    });
  };
  const attach = (node: TerminalElement | null) => {
    rootNode = node ?? undefined;
    if (typeof ref === "function") ref(node);
    else if (ref && typeof ref === "object" && "current" in ref)
      (ref as { current: TerminalElement | null }).current = node;
    if (!node) return;
    mounted = true;
    const offResize = app.backend.onResize(() =>
      queueMicrotask(updatePlacement),
    );
    registerDisposable(node, () => {
      mounted = false;
      offResize();
    });
    queueMicrotask(updatePlacement);
  };
  const buildTree = (extra: Record<string, unknown> = {}) =>
    h(
      "scrollbox",
      {
        position: "absolute",
        left: app.bind(placement, (position) => position?.left ?? 0),
        top: app.bind(placement, (position) => position?.top ?? 0),
        width: app.bind(placement, (position) => position?.width ?? width),
        height: app.bind(placement, (position) =>
          Math.min(menuHeight, position?.maxHeight ?? 0),
        ),
        overflow: "hidden",
        focusable: false,
        scrollX: false,
        flexDirection: "column",
        border: border ?? "single",
        borderColor: "border",
        backgroundColor: "surface",
        zIndex: 600,
        ...extra,
        ...rest,
      },
      ...items.map((item) => {
        let row: TerminalElement | undefined;
        return h(
          "box",
          {
            flexDirection: "row",
            justifyContent: "space-between",
            paddingX: 1,
            focusable: !item.disabled,
            disabled: Boolean(item.disabled),
            ref: (node: TerminalElement | null) => {
              row = node ?? undefined;
            },
            onFocus: () => {
              if (rootNode && row)
                app.focusManager.scrollChildIntoView(rootNode, row);
            },
            onPress: () => {
              if (item.disabled) return;
              if (onClose) trap.hide();
              (item.action ?? item.onPress)?.();
              onClose?.();
            },
          },
          h("text", { color: item.disabled ? "muted" : "text" }, item.label),
          ...(item.shortcut
            ? [h("text", { color: "muted" }, item.shortcut)]
            : []),
        );
      }),
    );
  if (typeof visible === "boolean") {
    if (!visible) return null;
    return buildTree({
      ref: (node: TerminalElement | null) => {
        attach(node);
        if (node) {
          trap.show();
          registerDisposable(node, () => trap.hide());
        }
      },
    });
  }
  const control = presenceVisibility(visible, {
    onShow: () => {
      updatePlacement();
      trap.show();
    },
    onHide: () => trap.hide(),
  });
  return buildTree({
    ref: (node: TerminalElement | null) => {
      attach(node);
      control.ref(node);
    },
    visible: app.bind(control.visible),
  });
};

export interface BreadcrumbItem {
  label: string;
  onPress?: () => void;
  href?: string;
}

export interface BreadcrumbsProps extends LooseProps {
  items?: (string | BreadcrumbItem)[];
  separator?: string;
}

export const Breadcrumbs: Component<BreadcrumbsProps> = (props) => {
  const { items = [], separator = "›", ...rest } = props;
  const normalized = items.map((item) =>
    typeof item === "string" ? { label: item } : item,
  );
  const nodes: Child[] = [];
  normalized.forEach((item, index) => {
    if (index > 0) nodes.push(h("text", { color: "muted" }, ` ${separator} `));
    const isLast = index === normalized.length - 1;
    nodes.push(
      h(
        "text",
        {
          color: isLast ? "text" : "primary",
          bold: isLast,
          ...(item.onPress && !isLast
            ? { onPress: item.onPress, focusable: true }
            : {}),
        },
        item.label,
      ),
    );
  });
  return h("box", { flexDirection: "row", gap: 0, ...rest }, ...nodes);
};

export interface WizardStep {
  title?: string;
  label?: string;
  content?: Child | Child[] | (() => Child | Child[]);
  component?: () => Child;
  validate?: () => boolean | string;
}

export interface WizardProps extends LooseProps {
  steps?: WizardStep[];
  step?: number | ReadableSignal<number>;
  current?: number | ReadableSignal<number>;
  onStepChange?: (index: number) => void;
  onComplete?: () => void;
  onCancel?: () => void;
  width?: number;
}

export const Wizard: Component<WizardProps> = (props) => {
  const app = getApp();
  const {
    steps = [],
    step,
    current,
    onStepChange,
    onComplete,
    onCancel,
    width = 60,
    ...rest
  } = props;
  const initialState = current ?? step ?? 0;
  const controlled = isSignalLike(initialState);
  const local = app.reactive(
    controlled
      ? Number(getValue(initialState as ReadableSignal<number>)) || 0
      : Number(initialState) || 0,
  );
  const source = controlled ? (initialState as ReadableSignal<number>) : local;
  const setIndex = (next: number) => {
    const clamped = Math.max(0, Math.min(steps.length - 1, next));
    if (controlled) {
      try {
        tryWriteSignal(source, clamped);
      } catch {
        /* derived */
      }
    } else local(clamped);
    onStepChange?.(clamped);
  };
  const advance = () => {
    const index = Number(getValue(source) ?? 0);
    const stepDef = steps[index];
    const validation = stepDef?.validate?.();
    if (typeof validation === "string") return;
    if (validation === false) return;
    if (index >= steps.length - 1) onComplete?.();
    else setIndex(index + 1);
  };
  const back = () => {
    const index = Number(getValue(source) ?? 0);
    if (index <= 0) onCancel?.();
    else setIndex(index - 1);
  };
  // Step contents are mounted once (in this build) and toggled via
  // `visible`, because content nodes passed as props cannot be re-emitted
  // by later block builds. Header/dots/buttons are rebuilt per step.
  const renderContent = (stepDef: WizardStep): Child[] => {
    const content = stepDef.content;
    const rendered =
      typeof content === "function"
        ? (content as () => Child | Child[])()
        : stepDef.component
          ? stepDef.component()
          : content;
    return rendered !== undefined ? childArgs(rendered) : [];
  };
  return h(
    "box",
    { flexDirection: "column", width, gap: 1, ...rest },
    app.block(source, (index) => {
      const active = steps[index ?? 0];
      return h(
        "box",
        { flexDirection: "column", gap: 1 },
        h(
          "box",
          { flexDirection: "row", justifyContent: "space-between" },
          h(
            "text",
            { bold: true, color: "primary" },
            active?.title ?? active?.label ?? `Step ${(index ?? 0) + 1}`,
          ),
          h(
            "text",
            { color: "muted" },
            `${(index ?? 0) + 1} / ${steps.length}`,
          ),
        ),
        h(
          "box",
          { flexDirection: "row", gap: 1 },
          ...steps.map((_item, i) =>
            h(
              "text",
              { color: i <= (index ?? 0) ? "primary" : "muted" },
              i <= (index ?? 0) ? "●" : "○",
            ),
          ),
        ),
      );
    }),
    ...steps.map((stepDef, i) =>
      h(
        "box",
        {
          flexDirection: "column",
          visible: app.bind(
            source,
            (current: unknown) => Number(current ?? 0) === i,
          ),
        },
        ...renderContent(stepDef),
      ),
    ),
    app.block(source, (index) =>
      h(
        "box",
        { flexDirection: "row", justifyContent: "space-between" },
        h(Button, { onPress: back }, (index ?? 0) === 0 ? "Cancel" : "Back"),
        h(
          Button,
          { variant: "primary", onPress: advance },
          (index ?? 0) >= steps.length - 1 ? "Finish" : "Next",
        ),
      ),
    ),
  );
};

export interface SplitPaneProps extends LooseProps {
  children?: Child | Child[];
  left?: Child | Child[];
  right?: Child | Child[];
  top?: Child | Child[];
  bottom?: Child | Child[];
  vertical?: boolean;
  ratio?: number;
  showDivider?: boolean;
}

export const SplitPane: Component<SplitPaneProps> = (props) => {
  const {
    children,
    left,
    right,
    top,
    bottom,
    vertical,
    ratio = 0.5,
    showDivider = true,
    ...rest
  } = props;
  const kids = childArgs(children);
  const first = left ?? top ?? (kids.length > 0 ? kids[0] : null);
  const second = right ?? bottom ?? (kids.length > 1 ? kids[1] : kids.slice(1));
  const firstRatio = Math.max(0, Math.min(1, ratio));
  return h(
    "box",
    {
      flexDirection: vertical ? "column" : "row",
      flexGrow: 1,
      ...rest,
    },
    h(
      "box",
      {
        flexDirection: "column",
        flexGrow: firstRatio,
        flexBasis: 0,
        minWidth: vertical ? undefined : 0,
        minHeight: vertical ? 0 : undefined,
      },
      ...childArgs(first),
    ),
    ...(showDivider
      ? [
          vertical
            ? h("divider", { height: 1, backgroundColor: "border" })
            : h("box", { width: 1, height: "100%", backgroundColor: "border" }),
        ]
      : []),
    h(
      "box",
      {
        flexDirection: "column",
        flexGrow: 1 - firstRatio,
        flexBasis: 0,
        minWidth: vertical ? undefined : 0,
        minHeight: vertical ? 0 : undefined,
      },
      ...childArgs(second),
    ),
  );
};

/** Plays an enter transition when the element mounts. */
export const TransitionIn: Component<{
  enter?: TransitionEffect;
  children?: Child | Child[];
  [key: string]: unknown;
}> = (props) => {
  const { enter, children, ...rest } = props;
  let playback: ReturnType<typeof createTransitionPlayback> | undefined;
  const ref = (node: TerminalElement | null) => {
    if (!node) {
      playback?.cancel();
      playback = undefined;
      return;
    }
    if (!enter) return;
    playback = createTransitionPlayback(node, enter, "enter");
    void playback.play();
  };
  return h(
    "box",
    { ref, flexDirection: "column", ...rest },
    ...childArgs(children),
  );
};

export interface ScreenManagerProps extends LooseProps {
  screens?: Record<
    string,
    Child | Child[] | (() => Child | Child[]) | Component<LooseProps>
  >;
  screen?: string | ReadableSignal<string>;
  initial?: string;
  onScreenChange?: (name: string) => void;
  enter?: TransitionEffect;
  exit?: TransitionEffect;
}

/** Switches between named screens with enter transitions. */
export const ScreenManager: Component<ScreenManagerProps> = (props) => {
  const app = getApp();
  const {
    screens = {},
    screen,
    initial,
    enter = fade({ duration: 180 }),
    exit,
    onScreenChange,
    ...rest
  } = props as ScreenManagerProps & { exit?: TransitionEffect };
  const first = initial ?? screen ?? Object.keys(screens)[0] ?? "";
  const controlled = isSignalLike(first);
  const local = app.reactive(
    controlled
      ? String(getValue(first as ReadableSignal<string>))
      : String(first),
  );
  const source = controlled ? (first as ReadableSignal<string>) : local;
  // All screens are mounted once and toggled via `visible` (with enter/exit
  // transitions), because screen content nodes passed as props cannot be
  // re-emitted by later block builds.
  const renderScreen = (key: string) => {
    const control = presenceVisibility(() => String(getValue(source)) === key, {
      enter,
      exit,
    });
    const screenDef = screens[key];
    const content =
      typeof screenDef === "function"
        ? h(screenDef as Component<LooseProps>, null)
        : screenDef;
    return h(
      "box",
      {
        flexDirection: "column",
        ref: control.ref,
        visible: app.bind(control.visible),
      },
      ...childArgs(content),
    );
  };
  let lastNotified: string | undefined;
  return h(
    "box",
    { flexDirection: "column", flexGrow: 1, ...rest },
    app.block(source as ReadableSignal<string>, (name) => {
      const key = String(name ?? "");
      if (key !== lastNotified) {
        lastNotified = key;
        onScreenChange?.(key);
      }
      return null;
    }),
    ...Object.keys(screens).map(renderScreen),
    (() => {
      const control = presenceVisibility(
        () => !(String(getValue(source)) in screens),
        {},
      );
      return h(
        "box",
        {
          flexDirection: "column",
          ref: control.ref,
          visible: app.bind(control.visible),
        },
        h("text", { color: "muted" }, "Unknown screen"),
      );
    })(),
  );
};

export interface ThemeToggleProps extends LooseProps {
  /** Theme names to cycle through. Defaults to ["dark", "light"]. */
  themes?: string[];
  labels?: Record<string, string>;
}

export const ThemeToggle: Component<ThemeToggleProps> = (props) => {
  const app = getApp();
  const { themes = ["dark", "light"], labels, ...rest } = props;
  const cycle = () => {
    const current = app.theme.get().name;
    const index = themes.indexOf(current);
    app.theme.set(themes[(index + 1) % themes.length] ?? "dark");
  };
  return h(
    Button,
    { ...rest, onPress: cycle },
    app.bind(app.theme.signal, (theme) => {
      const name = theme?.name ?? "dark";
      return labels?.[name] ?? name;
    }),
  );
};

export interface AccordionItem {
  title: string;
  content?: Child | Child[] | (() => Child | Child[]);
  children?: Child | Child[];
  disabled?: boolean;
  defaultOpen?: boolean;
}

export interface AccordionProps extends LooseProps {
  items?: AccordionItem[];
  multiple?: boolean;
  onToggle?: (index: number, open: boolean) => void;
}

export const Accordion: Component<AccordionProps> = (props) => {
  const app = getApp();
  const { items = [], multiple = false, onToggle, ...rest } = props;
  const initial = new Set<number>(
    items.flatMap((item, i) => (item.defaultOpen ? [i] : [])),
  );
  const openSignal = app.reactive<Set<number>>(initial);
  const toggle = (index: number) => {
    const current = new Set(getValue(openSignal) ?? new Set());
    const willOpen = !current.has(index);
    if (multiple) {
      if (willOpen) current.add(index);
      else current.delete(index);
    } else {
      current.clear();
      if (willOpen) current.add(index);
    }
    openSignal(current);
    onToggle?.(index, willOpen);
  };
  return h(
    "box",
    { flexDirection: "column", ...rest },
    ...items.map((item, index) => {
      const content =
        typeof item.content === "function"
          ? (item.content as () => Child | Child[])()
          : item.content !== undefined
            ? item.content
            : item.children;
      return h(
        "box",
        { flexDirection: "column" },
        h(
          "box",
          {
            flexDirection: "row",
            gap: 1,
            paddingX: 1,
            focusable: !item.disabled,
            disabled: Boolean(item.disabled),
            onPress: item.disabled ? undefined : () => toggle(index),
          },
          h(
            "text",
            { color: "primary" },
            app.bind(openSignal, (open) =>
              (open ?? new Set()).has(index) ? "▾" : "▸",
            ),
          ),
          h(
            "text",
            {
              bold: app.bind(openSignal, (open) =>
                (open ?? new Set()).has(index),
              ),
              color: item.disabled ? "muted" : "text",
            },
            item.title,
          ),
        ),
        h(
          "box",
          {
            flexDirection: "column",
            visible: app.bind(openSignal, (open) =>
              (open ?? new Set()).has(index),
            ),
          },
          ...childArgs(content),
        ),
      );
    }),
  );
};

export interface CarouselProps extends LooseProps {
  items?: (Child | { content?: Child | Child[] })[];
  children?: Child | Child[];
  index?: number | ReadableSignal<number>;
  onChange?: (index: number) => void;
  loop?: boolean;
  showIndicators?: boolean;
}

export const Carousel: Component<CarouselProps> = (props) => {
  const app = getApp();
  const {
    items,
    children,
    index,
    onChange,
    loop = true,
    showIndicators = true,
    ...rest
  } = props;
  const slides: (Child | Child[])[] =
    items !== undefined
      ? items.map((item) =>
          item &&
          typeof item === "object" &&
          !Array.isArray(item) &&
          "content" in item
            ? ((item as { content?: Child | Child[] }).content ?? [])
            : (item as Child),
        )
      : childArgs(children);
  const controlled = isSignalLike<number>(index);
  const local = app.reactive(
    controlled
      ? Number(getValue(index as ReadableSignal<number>)) || 0
      : Number(index) || 0,
  );
  const source = controlled ? (index as ReadableSignal<number>) : local;
  const go = (next: number) => {
    const total = Math.max(1, slides.length);
    let clamped = next;
    if (loop) clamped = ((next % total) + total) % total;
    else clamped = Math.max(0, Math.min(total - 1, next));
    if (controlled) tryWriteSignal(source, clamped);
    else local(clamped);
    onChange?.(clamped);
  };
  const stepBy = (delta: number) => go((Number(getValue(source)) || 0) + delta);
  return h(
    "box",
    {
      flexDirection: "column",
      focusable: true,
      onKeyDown: (event: { name?: string; preventDefault?: () => void }) => {
        if (event.name === "right") {
          event.preventDefault?.();
          stepBy(1);
        } else if (event.name === "left") {
          event.preventDefault?.();
          stepBy(-1);
        }
      },
      ...rest,
    },
    ...slides.map((slide, i) =>
      h(
        "box",
        {
          flexDirection: "column",
          visible: app.bind(source, (current) => Number(current ?? 0) === i),
        },
        ...childArgs(slide),
      ),
    ),
    h(
      "box",
      { flexDirection: "row", gap: 1, alignItems: "center" },
      h(Button, { onPress: () => stepBy(-1) }, "‹"),
      ...(showIndicators
        ? slides.map((_slide, i) =>
            h(
              "text",
              {
                color: app.bind(source, (current) =>
                  Number(current ?? 0) === i ? "primary" : "muted",
                ),
                onPress: () => go(i),
                focusable: true,
              },
              app.bind(source, (current) =>
                Number(current ?? 0) === i ? "●" : "○",
              ),
            ),
          )
        : []),
      h(Button, { onPress: () => stepBy(1) }, "›"),
    ),
  );
};

export interface StatusBarProps extends LooseProps {
  left?: string | Child;
  center?: string | Child;
  right?: string | Child;
  items?: string[];
}

export const StatusBar: Component<StatusBarProps> = (props) => {
  const { left, center, right, items, ...rest } = props;
  const content = items
    ? [h("text", { color: "muted" }, items.join("  │  "))]
    : [];
  return h(
    "box",
    {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      height: 1,
      paddingX: 1,
      backgroundColor: "surface",
      flexShrink: 0,
      ...rest,
    },
    h("text", null, left ?? content[0] ?? ""),
    ...(center !== undefined ? [h("text", null, center)] : []),
    h("text", { color: "muted" }, right ?? ""),
  );
};

registerComponent("appshell", AppShell);
registerComponent("sidebar", Sidebar);
registerComponent("header", Header);
registerComponent("footer", Footer);
registerComponent("modal", Modal);
registerComponent("drawer", Drawer);
registerComponent("commandpalette", CommandPalette);
registerComponent("command-palette", CommandPalette);
registerComponent("contextmenu", ContextMenu);
registerComponent("context-menu", ContextMenu);
registerComponent("breadcrumbs", Breadcrumbs);
registerComponent("wizard", Wizard);
registerComponent("splitpane", SplitPane);
registerComponent("split-pane", SplitPane);
registerComponent("screenmanager", ScreenManager);
registerComponent("screen-manager", ScreenManager);
registerComponent("statusbar", StatusBar);
registerComponent("themetoggle", ThemeToggle);
registerComponent("accordion", Accordion);
registerComponent("carousel", Carousel);
