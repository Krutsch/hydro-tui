import { getValue } from "hydro-js/renderer";
// deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
import { h } from "../jsx.js";
import type {
  Child,
  Component,
  ReadableSignal,
  LooseProps,
  TerminalElement,
} from "../types.js";
import { registerDisposable } from "../renderer/lifecycle.js";
import type { Animation } from "../motion/animation.js";
import { presenceVisibility } from "../motion/presence.js";
import { fade } from "../motion/transitions.js";
import { childArgs, clamp, getApp, isSignalLike } from "./helpers.js";
import { registerComponent } from "./registry.js";
import { Button } from "./inputs.js";

export const SPINNER_FRAMES: Record<string, string[]> = {
  dots: ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"],
  line: ["-", "\\", "|", "/"],
  arc: ["◜", "◝", "◞", "◟"],
  bounce: ["⠁", "⠂", "⠄", "⠂"],
  pulse: ["●", "◉", "○", "◉"],
};

export interface SpinnerProps extends LooseProps {
  label?: string | Child;
  children?: Child | Child[];
  frames?: string[];
  type?: string;
  interval?: number;
  color?: string;
  active?: boolean | ReadableSignal<boolean>;
  id?: string;
  order?: number;
}

export const Spinner: Component<SpinnerProps> = (props) => {
  const app = getApp();
  const {
    label,
    children,
    frames: customFrames,
    type = "dots",
    interval = 90,
    color = "primary",
    active = true,
    ...rest
  } = props;
  const frames = customFrames ?? SPINNER_FRAMES[type] ?? SPINNER_FRAMES.dots!;
  const frame = app.reactive(0);
  let animation: Animation | undefined;
  let running = false;
  const stop = () => {
    animation?.cancel();
    animation = undefined;
    running = false;
  };
  const start = () => {
    // Reduced motion: stay on the first frame instead of animating.
    if (running || app.motion.reducedMotion || frames.length <= 1) return;
    running = true;
    const state = { value: 0 };
    animation = app.motion.animate(
      state,
      { value: 1 },
      {
        duration: Math.max(16, interval) * frames.length,
        easing: "linear",
        loop: true,
        onUpdate: (progress) => {
          const index = Math.min(
            frames.length - 1,
            Math.max(0, Math.floor(progress * frames.length)),
          );
          if (getValue(frame) !== index) frame(index);
        },
      },
    );
  };
  const activeSignal = isSignalLike<boolean>(active) ? active : undefined;
  const staticallyActive = activeSignal
    ? Boolean(getValue(activeSignal))
    : active !== false;
  const ref = (node: unknown) => {
    if (node) {
      if (staticallyActive) start();
    } else {
      stop();
    }
  };
  const text = app.bind(
    frame,
    (index) => frames[(index ?? 0) % frames.length] ?? frames[0]!,
  );
  const content =
    children !== undefined
      ? childArgs(children)
      : label !== undefined
        ? [label]
        : [];
  return (
    <box ref={ref} flexDirection="row" gap={1} {...rest}>
      {activeSignal &&
        app.block(activeSignal, (value) => {
          const want = Boolean(value);
          queueMicrotask(() => {
            if (want) start();
            else stop();
          });
          return null;
        })}
      <text color={color}>{text}</text>
      {content.length > 0 && <text>{content}</text>}
    </box>
  );
};

export interface ProgressProps extends LooseProps {
  value?: number | ReadableSignal<number>;
  max?: number;
  width?: number;
  label?: string;
  showValue?: boolean;
  color?: string;
  trackColor?: string;
  filledChar?: string;
  emptyChar?: string;
  id?: string;
  order?: number;
}

export const Progress: Component<ProgressProps> = (props) => {
  const app = getApp();
  const {
    value = 0,
    max = 100,
    width = 20,
    label,
    showValue = true,
    color = "primary",
    trackColor = "muted",
    filledChar = "█",
    emptyChar = "░",
    ...rest
  } = props;
  const source = isSignalLike<number>(value)
    ? value
    : app.reactive<number>(Number(value) || 0);
  const filledBind = app.bind(source, (raw) => {
    const current = clamp(Number(raw) || 0, 0, max);
    const ratio = max <= 0 ? 0 : current / max;
    return filledChar.repeat(Math.round(ratio * width));
  });
  const emptyBind = app.bind(source, (raw) => {
    const current = clamp(Number(raw) || 0, 0, max);
    const ratio = max <= 0 ? 0 : current / max;
    return emptyChar.repeat(Math.max(0, width - Math.round(ratio * width)));
  });
  const percent = app.bind(
    source,
    (raw) =>
      `${Math.round((clamp(Number(raw) || 0, 0, max) / (max || 1)) * 100)}%`,
  );
  const barNode = (
    <text>
      <span color={color}>{filledBind}</span>
      <span color={trackColor}>{emptyBind}</span>
    </text>
  );
  const valueNode = showValue ? <text color="muted">{percent}</text> : null;
  if (label !== undefined) {
    return (
      <box flexDirection="column" width={width + (showValue ? 6 : 0)} {...rest}>
        <box flexDirection="row" justifyContent="space-between">
          <text color="text">{label}</text>
          {valueNode}
        </box>
        {barNode}
      </box>
    );
  }
  return (
    <box flexDirection="row" gap={1} {...rest}>
      {barNode}
      {valueNode}
    </box>
  );
};

export interface BadgeProps extends LooseProps {
  children?: Child | Child[];
  label?: string;
  color?: string;
  variant?: string;
  [key: string]: unknown;
}

export const Badge: Component<BadgeProps> = (props) => {
  const {
    children,
    label,
    color,
    variant,
    border,
    backgroundColor,
    paddingX,
    ...rest
  } = props;
  return (
    <box
      border={border ?? false}
      paddingX={paddingX ?? 1}
      flexShrink={0}
      {...(variant ? { variant } : {})}
      {...(backgroundColor ? { backgroundColor } : {})}
      {...(color ? { color } : {})}
      {...rest}
    >
      {children !== undefined ? children : (label ?? "")}
    </box>
  );
};

export interface AlertProps extends LooseProps {
  title?: string;
  children?: Child | Child[];
  message?: string;
  variant?: "info" | "success" | "warning" | "error" | string;
  icon?: string;
  dismissible?: boolean;
  onDismiss?: () => void;
}

const ALERT_ICONS: Record<string, string> = {
  info: "ℹ",
  success: "✔",
  warning: "⚠",
  error: "✖",
  danger: "✖",
};

export const Alert: Component<AlertProps> = (props) => {
  const {
    title,
    children,
    message,
    variant = "info",
    icon,
    dismissible,
    onDismiss,
    border,
    ...rest
  } = props;
  const semantic = variant === "danger" ? "error" : variant;
  const glyph = icon ?? ALERT_ICONS[variant] ?? "ℹ";
  const body =
    children !== undefined
      ? childArgs(children)
      : message !== undefined
        ? [message]
        : [];
  return (
    <box
      border={border ?? "rounded"}
      borderColor={semantic}
      flexDirection="row"
      gap={1}
      paddingX={1}
      {...rest}
    >
      <text color={semantic}>{glyph}</text>
      <box flexDirection="column" flexGrow={1}>
        {title ? (
          <text color={semantic} bold>
            {title}
          </text>
        ) : null}
        {body.length > 0 && <text color="text">{body}</text>}
      </box>
      {dismissible && (
        <text color="muted" onPress={onDismiss}>
          ✕
        </text>
      )}
    </box>
  );
};

export type ToastVariant = "info" | "success" | "warning" | "error";

export interface ToastOptions {
  id?: string;
  title?: string;
  message?: string;
  variant?: ToastVariant;
  duration?: number;
}

export interface ToastItem extends ToastOptions {
  id: string;
  title?: string;
  message: string;
  variant: ToastVariant;
  duration: number;
}

export interface ToastManager {
  readonly toasts: ReadableSignal<ToastItem[]>;
  notify(input: string | ToastOptions): ToastItem;
  dismiss(id: string): void;
  clear(): void;
}

let toastSequence = 0;

/** Imperative toast queue usable with NotificationCenter. */
export function createToastManager(initial: ToastItem[] = []): ToastManager {
  const app = getApp();
  const signal = app.reactive<ToastItem[]>([...initial]);
  const dismiss = (id: string) => {
    signal((getValue(signal) ?? []).filter((item) => item.id !== id));
  };
  const schedule = (item: ToastItem) => {
    if (!(item.duration > 0)) return;
    app.motion.defer(() => dismiss(item.id), item.duration);
  };
  return {
    toasts: signal as ReadableSignal<ToastItem[]>,
    notify(input) {
      const raw = typeof input === "string" ? { message: input } : input;
      const id = raw.id ?? `toast-${++toastSequence}`;
      const item: ToastItem = {
        id,
        title: raw.title,
        message: raw.message ?? raw.title ?? "",
        variant: raw.variant ?? "info",
        duration: raw.duration ?? 3000,
      };
      signal([...(getValue(signal) ?? []), item]);
      schedule(item);
      return item;
    },
    dismiss,
    clear: () => signal([]),
  };
}

export interface ToastProps extends LooseProps {
  message?: string;
  title?: string;
  variant?: ToastVariant;
  visible?: boolean | ReadableSignal<boolean>;
  onDismiss?: () => void;
  children?: Child | Child[];
}

export const Toast: Component<ToastProps> = (props) => {
  const {
    message,
    title,
    variant = "info",
    visible,
    onDismiss,
    children,
    ...rest
  } = props;
  const semantic = variant;
  const glyph =
    variant === "success"
      ? "✔"
      : variant === "error"
        ? "✖"
        : variant === "warning"
          ? "⚠"
          : "ℹ";
  const buildTree = (extra: Record<string, unknown> = {}) => (
    <box
      border="rounded"
      borderColor={semantic}
      backgroundColor="surface"
      flexDirection="row"
      gap={1}
      paddingX={1}
      alignItems="center"
      {...extra}
      {...rest}
    >
      <text color={semantic}>{glyph}</text>
      <box flexDirection="column" flexGrow={1}>
        {title ? (
          <text bold color="text">
            {title}
          </text>
        ) : null}
        {message ? <text color="muted">{message}</text> : null}
        {children}
      </box>
      {onDismiss && (
        <text color="muted" onPress={onDismiss}>
          ✕
        </text>
      )}
    </box>
  );
  if (visible === undefined) return buildTree();
  if (typeof visible === "boolean") return visible ? buildTree() : null;
  const app = getApp();
  const control = presenceVisibility(visible, {
    enter: fade({ duration: 160 }),
    exit: fade({ duration: 120 }),
  });
  return buildTree({ ref: control.ref, visible: app.bind(control.visible) });
};

export interface NotificationCenterProps extends LooseProps {
  manager?: ToastManager;
  position?: "top-right" | "top-left" | "bottom-right" | "bottom-left";
  max?: number;
}

/**
 * Stacked toast notifications rendered above the rest of the interface.
 * Slots are mounted once and toggled by visibility: unmounting bordered
 * toast boxes inside the absolute overlay leaves ghost border fragments
 * in the retained scene, and remounting per change replays animations.
 */
export const NotificationCenter: Component<NotificationCenterProps> = (
  props,
) => {
  const app = getApp();
  const { manager, position = "top-right", max = 4, ...rest } = props;
  const local = manager ?? createToastManager();
  const align = position.endsWith("left") ? "flex-start" : "flex-end";
  const justify = position.startsWith("bottom") ? "flex-end" : "flex-start";
  const slotCount = Math.max(1, max);
  const itemAtSlot = (
    list: ToastItem[] | undefined,
    slot: number,
  ): ToastItem | undefined => (list ?? []).slice(-slotCount)[slot];
  const iconFor = (variant: string | undefined) =>
    variant === "success"
      ? "✔"
      : variant === "error"
        ? "✖"
        : variant === "warning"
          ? "⚠"
          : "ℹ";
  const slots = Array.from({ length: slotCount }, (_, slot) => {
    const control = presenceVisibility(
      () => itemAtSlot(getValue(local.toasts), slot) !== undefined,
      { enter: fade({ duration: 160 }), exit: fade({ duration: 120 }) },
    );
    return (
      <box
        ref={control.ref}
        visible={app.bind(control.visible)}
        border="rounded"
        borderColor={app.bind(local.toasts, (list) =>
          itemAtSlot(list, slot)
            ? (itemAtSlot(list, slot)?.variant ?? "info")
            : "info",
        )}
        backgroundColor="surface"
        flexDirection="row"
        gap={1}
        paddingX={1}
        alignItems="center"
      >
        <text
          color={app.bind(
            local.toasts,
            (list) => itemAtSlot(list, slot)?.variant ?? "info",
          )}
        >
          {app.bind(local.toasts, (list) =>
            iconFor(itemAtSlot(list, slot)?.variant),
          )}
        </text>
        <box flexDirection="column" flexGrow={1}>
          <text
            bold
            color="text"
            visible={app.bind(
              local.toasts,
              (list) => itemAtSlot(list, slot)?.title != null,
            )}
          >
            {app.bind(
              local.toasts,
              (list) => itemAtSlot(list, slot)?.title ?? "",
            )}
          </text>
          <text color="muted">
            {app.bind(
              local.toasts,
              (list) => itemAtSlot(list, slot)?.message ?? "",
            )}
          </text>
        </box>
        <text
          color="muted"
          onPress={() => {
            const item = itemAtSlot(getValue(local.toasts), slot);
            if (item) local.dismiss(item.id);
          }}
        >
          ✕
        </text>
      </box>
    );
  });
  return (
    <box
      position="absolute"
      width="100%"
      height="100%"
      flexDirection="column"
      alignItems={align}
      justifyContent={justify}
      zIndex={1000}
      {...rest}
    >
      <box flexDirection="column" gap={1} width={36}>
        {slots}
      </box>
    </box>
  );
};

export interface SkeletonProps extends LooseProps {
  width?: number;
  height?: number;
  lines?: number;
  char?: string;
  color?: string;
  rounded?: boolean;
}

export const Skeleton: Component<SkeletonProps> = (props) => {
  const {
    width = 24,
    height,
    lines = 3,
    char = "░",
    color = "surfaceHover",
    rounded,
    ...rest
  } = props;
  const count = height ?? lines;
  const rows = Array.from({ length: Math.max(1, count) }, (_, i) => {
    const rowWidth =
      height !== undefined
        ? width
        : Math.max(4, width - (i === count - 1 ? Math.floor(width * 0.35) : 0));
    return (
      <text key={i} color={color}>
        {char.repeat(Math.max(1, rowWidth))}
      </text>
    );
  });
  void rounded;
  return (
    <box flexDirection="column" width={width} {...rest}>
      {rows}
    </box>
  );
};

export interface StatusIndicatorProps extends LooseProps {
  status?:
    | "online"
    | "offline"
    | "busy"
    | "idle"
    | "success"
    | "warning"
    | "error"
    | string;
  label?: string | Child;
  children?: Child | Child[];
  pulse?: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  online: "success",
  success: "success",
  connected: "success",
  ok: "success",
  offline: "muted",
  idle: "muted",
  disconnected: "error",
  busy: "warning",
  warning: "warning",
  error: "error",
  failed: "error",
};

const STATUS_GLYPHS: Record<string, string> = {
  online: "●",
  success: "●",
  connected: "●",
  ok: "●",
  offline: "○",
  idle: "○",
  busy: "◐",
  warning: "▲",
  error: "✖",
  failed: "✖",
};

export const StatusIndicator: Component<StatusIndicatorProps> = (props) => {
  const { status = "idle", label, children, pulse, ...rest } = props;
  const color = STATUS_COLORS[status] ?? "muted";
  const glyph = STATUS_GLYPHS[status] ?? "●";
  const content =
    children !== undefined
      ? childArgs(children)
      : label !== undefined
        ? [label]
        : [];
  void pulse;
  return (
    <box flexDirection="row" gap={1} {...rest}>
      <text color={color}>{glyph}</text>
      {content.length > 0 && <text>{content}</text>}
    </box>
  );
};

export interface TooltipProps extends LooseProps {
  content?: string | Child;
  text?: string;
  visible?: boolean | ReadableSignal<boolean>;
  children?: Child | Child[];
  placement?: "top" | "bottom" | "left" | "right";
}

export const Tooltip: Component<TooltipProps> = (props) => {
  const {
    content,
    text,
    visible,
    children,
    placement = "bottom",
    onMouseOver,
    onMouseOut,
    ref,
    ...rest
  } = props;
  const trigger = childArgs(children);
  // The tip node is built fresh inside the block callback; the trigger
  // stays mounted outside the block so its (pre-built) nodes are only
  // ever emitted by the build that created them.
  const buildTip = () => <text color="muted">{content ?? text ?? ""}</text>;
  const placeTip = (tip: Child) => {
    if (placement === "left" || placement === "right") {
      return (
        <box flexDirection="row" gap={1}>
          {placement === "left" ? tip : trigger}
          {placement === "left" ? trigger : tip}
        </box>
      );
    }
    return (
      <box flexDirection="column">
        {trigger}
        {tip}
      </box>
    );
  };
  if (typeof visible === "boolean") {
    return (
      <box
        flexDirection="column"
        onMouseOver={onMouseOver}
        onMouseOut={onMouseOut}
        ref={ref}
        {...rest}
      >
        {visible ? (
          placeTip(buildTip())
        ) : (
          <box flexDirection="row">{trigger}</box>
        )}
      </box>
    );
  }
  const app = getApp();
  // Without an explicit `visible` prop the tip follows hover/focus of the
  // trigger wrapper; a signal prop drives it programmatically instead.
  const hoverVisible = app.reactive(false);
  let hovered = false;
  let focused = false;
  let dismissed = false;
  const update = () => hoverVisible((hovered || focused) && !dismissed);
  const shownSource = isSignalLike<boolean>(visible)
    ? (visible as ReadableSignal<boolean>)
    : hoverVisible;
  const hoverHandlers =
    visible === undefined
      ? {
          onMouseOver: (event: unknown) => {
            hovered = true;
            dismissed = false;
            update();
            if (typeof onMouseOver === "function") onMouseOver(event);
          },
          onMouseOut: (event: unknown) => {
            hovered = false;
            update();
            if (typeof onMouseOut === "function") onMouseOut(event);
          },
          ref: (node: TerminalElement | null) => {
            if (typeof ref === "function") ref(node);
            else if (ref && typeof ref === "object" && "current" in ref)
              (ref as { current: TerminalElement | null }).current = node;
            if (!node) return;
            let active = true;
            const syncFocus = () => {
              if (!active) return;
              const current = app.focusManager.currentEntry()?.node;
              const next = Boolean(
                current && app.focusManager.contains(node, current),
              );
              if (next !== focused) {
                focused = next;
                dismissed = false;
                update();
              }
            };
            const offFocus = app.focusManager.onChange(syncFocus);
            const offKey = app.interceptKey((event) => {
              if (event.name !== "escape" || !getValue(hoverVisible))
                return false;
              dismissed = true;
              update();
              return true;
            });
            registerDisposable(node, () => {
              active = false;
              offFocus();
              offKey();
            });
            queueMicrotask(syncFocus);
          },
        }
      : { onMouseOver, onMouseOut, ref };
  const tipBlock = app.block(shownSource, (value) =>
    value ? buildTip() : null,
  );
  return (
    <box flexDirection="column" {...hoverHandlers} {...rest}>
      {placeTip(tipBlock)}
    </box>
  );
};

export interface CopyButtonProps extends LooseProps {
  /** Text to copy (falls back to `value`). */
  text?: string;
  value?: string;
  label?: string;
  copiedLabel?: string;
  onCopy?: (text: string, ok: boolean) => void;
  children?: Child | Child[];
}

/** Button that copies text via the app clipboard and briefly shows feedback. */
export const CopyButton: Component<CopyButtonProps> = (props) => {
  const app = getApp();
  const {
    text,
    value,
    label = "Copy",
    copiedLabel = "Copied!",
    onCopy,
    children,
    ...rest
  } = props;
  const copied = app.reactive(false);
  const content = app.bind(copied, (done) => (done ? copiedLabel : label));
  return (
    <Button
      {...rest}
      onPress={() => {
        const payload = text ?? value ?? "";
        const ok = app.copy(payload);
        onCopy?.(payload, ok);
        if (ok) {
          copied(true);
          app.motion.defer(() => copied(false), 1500);
        }
      }}
    >
      {children !== undefined ? children : content}
    </Button>
  );
};

registerComponent("spinner", Spinner);
registerComponent("progress", Progress);
registerComponent("progressbar", Progress);
registerComponent("badge", Badge);
registerComponent("alert", Alert);
registerComponent("toast", Toast);
registerComponent("notificationcenter", NotificationCenter);
registerComponent("skeleton", Skeleton);
registerComponent("status", StatusIndicator);
registerComponent("statusindicator", StatusIndicator);
registerComponent("tooltip", Tooltip);
registerComponent("copybutton", CopyButton);
