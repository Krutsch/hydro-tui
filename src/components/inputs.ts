import { getValue } from "hydro-js/renderer";
import { computed } from "hydro-js/composition";
import { h } from "../jsx.js";
import type {
  Child,
  Component,
  ReadableSignal,
  LooseProps,
  TerminalElement,
} from "../types.js";
import { registerDisposable } from "../renderer/lifecycle.js";
import {
  childArgs,
  getApp,
  isSignalLike,
  stripUndefined,
  textWidth,
  tryWriteSignal,
} from "./helpers.js";
import { registerComponent } from "./registry.js";

export interface ButtonProps extends LooseProps {
  children?: Child | Child[];
  label?: string;
  variant?: string;
  disabled?: boolean;
  onPress?: () => void;
  onClick?: () => void;
  onKeyDown?: (event: unknown) => void;
  autoFocus?: boolean;
  id?: string;
  group?: string;
  order?: number;
}

/** Focusable, keyboard-activatable button rendered as a styled box. */
export const Button: Component<ButtonProps> = (props) => {
  const {
    children,
    label,
    variant,
    disabled,
    onPress,
    onClick,
    onKeyDown,
    border,
    borderColor,
    paddingX,
    paddingY,
    color,
    focus,
    hover,
    pressed,
    autoFocus,
    focusable,
    id,
    group,
    order,
    ...rest
  } = props;
  const handler = () => {
    if (disabled) return;
    onPress?.();
    onClick?.();
  };
  const content = children !== undefined ? childArgs(children) : [label ?? ""];
  const app = getApp();
  const themed = {
    border: border ?? "rounded",
    borderColor: borderColor ?? "border",
    color: color ?? (variant ? variant : "text"),
    paddingX: paddingX ?? 1,
    paddingY: paddingY ?? 0,
    flexDirection: "row" as const,
    flexShrink: 0,
    ...(autoFocus !== undefined ? { autoFocus } : {}),
    ...(focusable !== undefined
      ? { focusable: disabled ? false : focusable }
      : {}),
    ...(id !== undefined ? { id } : {}),
    ...(group !== undefined ? { group } : {}),
    ...(order !== undefined ? { order } : {}),
    hover: { backgroundColor: "surfaceHover", ...(hover ?? {}) },
    focus: { borderColor: "focus", ...(focus ?? {}) },
    pressed: { opacity: 0.75, ...(pressed ?? {}) },
    disabled: disabled === true,
    onPress: handler,
    ...(onKeyDown ? { onKeyDown } : {}),
  };
  void app;
  return h("box", { ...stripUndefined(themed), ...rest }, ...content);
};

export interface InputProps extends LooseProps {
  value?: string | ReadableSignal<string>;
  placeholder?: string;
  disabled?: boolean;
  /** Mark the field invalid (error styling); pair with `error` for a message. */
  invalid?: boolean | ReadableSignal<boolean>;
  /** Validation message shown under the field when `invalid` is true. */
  error?: string;
  /** When true and the value is empty, the field counts as invalid. */
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  autoFocus?: boolean;
  id?: string;
  group?: string;
  order?: number;
  onInput?: (value: string) => void;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => void;
  onKeyDown?: (event: unknown) => void;
}

function validation(
  value: ReadableSignal<string>,
  invalid: boolean | ReadableSignal<boolean> | undefined,
  required: boolean | undefined,
  error: string | undefined,
  ref: unknown,
) {
  const app = getApp();
  const state = computed(() =>
    invalid !== undefined
      ? Boolean(isSignalLike<boolean>(invalid) ? getValue(invalid) : invalid)
      : Boolean(required && !getValue(value)),
  );
  return {
    color: app.bind(state, (bad) => (bad ? "error" : "text")),
    error:
      error === undefined
        ? null
        : app.block(state, (bad) =>
            bad ? h("text", { color: "error" }, error) : null,
          ),
    ref: (node: TerminalElement | null) => {
      if (typeof ref === "function") ref(node);
      else if (ref && typeof ref === "object" && "current" in ref)
        (ref as { current: TerminalElement | null }).current = node;
      if (node) registerDisposable(node, () => state.dispose());
    },
  };
}

function maybeBindValue(value: unknown): unknown {
  if (isSignalLike(value))
    return getApp().bind(value as ReadableSignal<unknown>, (v) => v);
  return value;
}

/** Single-line text input wrapper around OpenTUI's InputRenderable. */
export const Input: Component<InputProps> = (props) => {
  const app = getApp();
  const { value, invalid, error, required, onInput, ref, ...rest } = props;
  const local = app.reactive(typeof value === "string" ? value : "");
  const source = isSignalLike<string>(value) ? value : local;
  const check = validation(source, invalid, required, error, ref);
  const inputNode = h("input", {
    height: 1,
    flexGrow: 1,
    ...stripUndefined(rest),
    ...(rest.textColor === undefined && (invalid !== undefined || required)
      ? { textColor: check.color }
      : {}),
    ref: check.ref,
    onInput: (next: string) => {
      if (!isSignalLike(value)) local(next);
      onInput?.(next);
    },
    ...(value !== undefined ? { value: maybeBindValue(value) } : {}),
  });
  if (error === undefined) return inputNode;
  return h(
    "box",
    { flexDirection: "column", flexGrow: 1 },
    inputNode,
    check.error,
  );
};

export interface TextareaProps extends LooseProps {
  value?: string | ReadableSignal<string>;
  initialValue?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean | ReadableSignal<boolean>;
  error?: string;
  required?: boolean;
  autoFocus?: boolean;
  id?: string;
  group?: string;
  order?: number;
  onInput?: (value: string) => void;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => void;
  onKeyDown?: (event: unknown) => void;
  [key: string]: unknown;
}

/** Multi-line text editor wrapper around OpenTUI's TextareaRenderable. */
export const Textarea: Component<TextareaProps> = (props) => {
  const app = getApp();
  const {
    value,
    initialValue,
    invalid,
    error,
    required,
    onInput,
    ref,
    ...rest
  } = props;
  const local = app.reactive(
    typeof value === "string" ? value : (initialValue ?? ""),
  );
  const source = isSignalLike<string>(value) ? value : local;
  const check = validation(source, invalid, required, error, ref);
  const textareaNode = h("textarea", {
    minHeight: 3,
    flexGrow: 1,
    ...stripUndefined(rest),
    ...(rest.textColor === undefined && (invalid !== undefined || required)
      ? { textColor: check.color }
      : {}),
    ref: check.ref,
    onInput: (next: string) => {
      if (!isSignalLike(value)) local(next);
      onInput?.(next);
    },
    ...(value !== undefined ? { value: maybeBindValue(value) } : {}),
    ...(initialValue !== undefined ? { initialValue } : {}),
  });
  if (error === undefined) return textareaNode;
  return h(
    "box",
    { flexDirection: "column", flexGrow: 1 },
    textareaNode,
    check.error,
  );
};

export interface PasswordProps extends LooseProps {
  value?: string | ReadableSignal<string>;
  placeholder?: string;
  mask?: string;
  disabled?: boolean;
  invalid?: boolean | ReadableSignal<boolean>;
  error?: string;
  required?: boolean;
  autoFocus?: boolean;
  id?: string;
  group?: string;
  order?: number;
  onInput?: (value: string) => void;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => void;
  onKeyDown?: (event: unknown) => void;
  [key: string]: unknown;
}

/**
 * Password entry built on InputRenderable. The real value is kept internally
 * and only a masked projection is rendered and emitted through `onSubmit`.
 */
export const Password: Component<PasswordProps> = (props) => {
  const app = getApp();
  const {
    value,
    mask = "•",
    onInput,
    onChange,
    onSubmit,
    invalid,
    error,
    required,
    ref,
    ...rest
  } = props;
  const maskChar = mask || "•";
  const maskValue = (text: string) => maskChar.repeat(text.length);
  const controlled = isSignalLike<string>(value);
  const seed = !controlled && value !== undefined ? String(value ?? "") : "";
  const real = app.reactive(seed);
  const masked = app.reactive(maskValue(seed));
  // Diff the masked display against the previous masked display using a
  // common prefix/suffix, which handles appends, deletions and mid-string
  // edits uniformly instead of assuming edits happen at the end.
  const diffReal = (
    previousMasked: string,
    currentReal: string,
    nextDisplay: string,
  ): string => {
    let prefix = 0;
    while (
      prefix < previousMasked.length &&
      prefix < nextDisplay.length &&
      previousMasked[prefix] === nextDisplay[prefix]
    )
      prefix++;
    let suffix = 0;
    while (
      suffix < previousMasked.length - prefix &&
      suffix < nextDisplay.length - prefix &&
      previousMasked[previousMasked.length - 1 - suffix] ===
        nextDisplay[nextDisplay.length - 1 - suffix]
    )
      suffix++;
    const removed = previousMasked.length - prefix - suffix;
    const inserted = nextDisplay.slice(prefix, nextDisplay.length - suffix);
    return (
      currentReal.slice(0, prefix) +
      inserted +
      currentReal.slice(prefix + removed)
    );
  };
  const handleInput = (nextDisplay: string) => {
    if (controlled) {
      const source = value as ReadableSignal<string>;
      const current = String(getValue(source) ?? "");
      const nextReal = diffReal(maskValue(current), current, nextDisplay);
      onInput?.(nextReal);
      onChange?.(nextReal);
      return;
    }
    const previous = getValue(masked) ?? "";
    const nextReal = diffReal(previous, getValue(real) ?? "", nextDisplay);
    real(nextReal);
    masked(maskValue(nextReal));
    onInput?.(nextReal);
    onChange?.(nextReal);
  };
  const displayValue = controlled
    ? app.bind(value as ReadableSignal<string>, (v) =>
        maskValue(String(v ?? "")),
      )
    : app.bind(masked);
  const check = validation(
    controlled ? value : real,
    invalid,
    required,
    error,
    ref,
  );
  const passwordNode = h("input", {
    height: 1,
    flexGrow: 1,
    ...stripUndefined(rest),
    ...(rest.textColor === undefined && (invalid !== undefined || required)
      ? { textColor: check.color }
      : {}),
    ref: check.ref,
    value: displayValue,
    onInput: handleInput,
    onSubmit: () =>
      onSubmit?.(
        controlled
          ? String(getValue(value as ReadableSignal<string>) ?? "")
          : (getValue(real) ?? ""),
      ),
  });
  if (error === undefined) return passwordNode;
  return h(
    "box",
    { flexDirection: "column", flexGrow: 1 },
    passwordNode,
    check.error,
  );
};

export interface CheckboxProps extends LooseProps {
  checked?: boolean | ReadableSignal<boolean>;
  label?: string | Child;
  children?: Child | Child[];
  onChange?: (checked: boolean) => void;
  onPress?: () => void;
  disabled?: boolean;
  id?: string;
  order?: number;
  autoFocus?: boolean;
}

export const Checkbox: Component<CheckboxProps> = (props) => {
  const app = getApp();
  const {
    checked,
    label,
    children,
    onChange,
    onPress,
    disabled,
    color: _color,
    ...rest
  } = props;
  const controlled = isSignalLike<boolean>(checked);
  const local = app.reactive(
    (controlled ? getValue(checked as ReadableSignal<boolean>) : checked) ??
      false,
  );
  const source = controlled ? (checked as ReadableSignal<boolean>) : local;
  const toggle = () => {
    if (disabled) return;
    const next = !getValue(source);
    if (controlled) {
      try {
        tryWriteSignal(source, next);
      } catch {
        /* derived signal */
      }
    } else {
      local(next);
    }
    onChange?.(next);
    onPress?.();
  };
  const content =
    children !== undefined
      ? childArgs(children)
      : label !== undefined
        ? [label]
        : [];
  return h(
    "box",
    {
      flexDirection: "row",
      gap: 1,
      focusable: !disabled,
      disabled: disabled === true,
      autoFocus: props.autoFocus,
      id: props.id,
      order: props.order,
      onPress: toggle,
      ...rest,
    },
    h(
      "text",
      { color: app.bind(source, (value) => (value ? "success" : "muted")) },
      app.bind(source, (value) => (value ? "☑" : "☐")),
    ),
    ...content,
  );
};

export const Radio: Component<CheckboxProps> = (props) => {
  const app = getApp();
  const { checked, label, children, onChange, onPress, disabled, ...rest } =
    props;
  const controlled = isSignalLike<boolean>(checked);
  const local = app.reactive(
    (controlled ? getValue(checked as ReadableSignal<boolean>) : checked) ??
      false,
  );
  const source = controlled ? (checked as ReadableSignal<boolean>) : local;
  const select = () => {
    if (disabled) return;
    if (controlled) {
      try {
        tryWriteSignal(source, true);
      } catch {
        /* derived */
      }
    } else {
      local(true);
    }
    onChange?.(true);
    onPress?.();
  };
  const content =
    children !== undefined
      ? childArgs(children)
      : label !== undefined
        ? [label]
        : [];
  return h(
    "box",
    {
      flexDirection: "row",
      gap: 1,
      focusable: !disabled,
      disabled: disabled === true,
      autoFocus: props.autoFocus,
      id: props.id,
      order: props.order,
      onPress: select,
      ...rest,
    },
    h(
      "text",
      { color: app.bind(source, (value) => (value ? "primary" : "muted")) },
      app.bind(source, (value) => (value ? "◉" : "○")),
    ),
    ...content,
  );
};

export interface RadioOption {
  label?: string;
  name?: string;
  value: unknown;
  disabled?: boolean;
}

export interface RadioGroupProps extends LooseProps {
  options?: RadioOption[] | string[];
  value?: unknown | ReadableSignal<unknown>;
  onChange?: (value: unknown) => void;
  label?: string;
  disabled?: boolean;
  id?: string;
  order?: number;
}

export const RadioGroup: Component<RadioGroupProps> = (props) => {
  const app = getApp();
  const { options = [], value, onChange, label, disabled, ...rest } = props;
  const normalized: RadioOption[] = options.map((option, index) =>
    typeof option === "string"
      ? { label: option, value: option }
      : { ...option, value: option.value ?? index },
  );
  const controlled = isSignalLike(value);
  const local = app.reactive(
    controlled ? getValue(value as ReadableSignal<unknown>) : value,
  );
  const source = controlled ? (value as ReadableSignal<unknown>) : local;
  const choose = (next: unknown) => {
    if (disabled) return;
    if (controlled) {
      try {
        tryWriteSignal(source, next);
      } catch {
        /* derived */
      }
    } else local(next);
    onChange?.(next);
  };
  const rows = normalized.map((option) => {
    const matches = (current: unknown) => Object.is(current, option.value);
    return h(
      "box",
      {
        flexDirection: "row",
        gap: 1,
        focusable: !disabled && !option.disabled,
        disabled: Boolean(disabled || option.disabled),
        onPress: () => choose(option.value),
      },
      h(
        "text",
        {
          color: app.bind(source, (current) =>
            matches(current) ? "primary" : "muted",
          ),
        },
        app.bind(source, (current) => (matches(current) ? "◉" : "○")),
      ),
      h("text", null, option.label ?? option.name ?? String(option.value)),
    );
  });
  return h(
    "box",
    { flexDirection: "column", gap: 0, ...rest },
    ...(label ? [h("text", { color: "muted" }, label)] : []),
    ...rows,
  );
};

export interface SwitchProps extends CheckboxProps {
  onLabel?: string;
  offLabel?: string;
}

export const Switch: Component<SwitchProps> = (props) => {
  const app = getApp();
  const {
    checked,
    label,
    children,
    onChange,
    onPress,
    disabled,
    onLabel = "ON",
    offLabel = "OFF",
    ...rest
  } = props;
  const controlled = isSignalLike<boolean>(checked);
  const local = app.reactive(
    (controlled ? getValue(checked as ReadableSignal<boolean>) : checked) ??
      false,
  );
  const source = controlled ? (checked as ReadableSignal<boolean>) : local;
  const toggle = () => {
    if (disabled) return;
    const next = !getValue(source);
    if (controlled) {
      try {
        tryWriteSignal(source, next);
      } catch {
        /* derived */
      }
    } else local(next);
    onChange?.(next);
    onPress?.();
  };
  const content =
    children !== undefined
      ? childArgs(children)
      : label !== undefined
        ? [label]
        : [];
  return h(
    "box",
    {
      flexDirection: "row",
      gap: 1,
      focusable: !disabled,
      disabled: disabled === true,
      autoFocus: props.autoFocus,
      id: props.id,
      order: props.order,
      onPress: toggle,
      ...rest,
    },
    h(
      "text",
      { color: app.bind(source, (value) => (value ? "success" : "muted")) },
      app.bind(source, (value) => (value ? `●━ ${onLabel}` : `━● ${offLabel}`)),
    ),
    ...content,
  );
};

export interface SelectOption {
  label?: string;
  name?: string;
  description?: string;
  value?: unknown;
  disabled?: boolean;
}

export interface SelectProps extends LooseProps {
  options?: (SelectOption | string)[];
  value?: number | ReadableSignal<number>;
  selectedIndex?: number | ReadableSignal<number>;
  onChange?: (option: unknown, index: number) => void;
  onSelect?: (option: unknown, index: number) => void;
  onSubmit?: (option: unknown, index: number) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  id?: string;
  order?: number;
  /** Render as a collapsed field with an overlay dropdown list. */
  dropdown?: boolean;
  [key: string]: unknown;
}

function normalizeSelectOptions(options: (SelectOption | string)[]) {
  return options.map((option, index) => {
    if (typeof option === "string")
      return { name: option, description: "", value: option, disabled: false };
    return {
      name: String(option.name ?? option.label ?? option.value ?? index),
      description: String(option.description ?? ""),
      value: option.value ?? option.name ?? option.label ?? index,
      disabled: Boolean(option.disabled),
    };
  });
}

/** Step from `from` toward `target` (by direction) until an enabled option is found. */
function skipDisabled(
  normalized: { disabled?: boolean }[],
  from: number,
  target: number,
): number {
  if (normalized.length === 0) return 0;
  let next = Math.max(0, Math.min(normalized.length - 1, target));
  const direction = next >= from ? 1 : -1;
  while (
    normalized[next]?.disabled &&
    next + direction >= 0 &&
    next + direction < normalized.length
  ) {
    next += direction;
  }
  return normalized[next]?.disabled ? from : next;
}

export const Select: Component<SelectProps> = (props) => {
  const app = getApp();
  const {
    options = [],
    value,
    selectedIndex,
    onChange,
    onSelect,
    onSubmit,
    disabled,
    dropdown,
    ...rest
  } = props;
  const normalized = normalizeSelectOptions(options);
  const controlledIndex =
    isSignalLike<number>(selectedIndex) || isSignalLike<number>(value);
  const initialIndex = (() => {
    const raw = selectedIndex ?? value;
    if (isSignalLike<number>(raw))
      return Number(getValue(raw as ReadableSignal<number>)) || 0;
    return typeof raw === "number" ? raw : 0;
  })();
  const local = app.reactive(initialIndex);
  const source = controlledIndex
    ? ((selectedIndex ?? value) as ReadableSignal<number>)
    : local;
  const emitChange = (next: number) => {
    const current = Number(getValue(source) ?? 0);
    const clamped = skipDisabled(normalized, current, next);
    if (clamped !== current) {
      if (controlledIndex) {
        try {
          tryWriteSignal(source, clamped);
        } catch {
          /* derived signal */
        }
      } else local(clamped);
      onChange?.(normalized[clamped], clamped);
    }
    return clamped;
  };
  const emitSelect = (next: number) => {
    const clamped = emitChange(next);
    const option = normalized[clamped];
    if (option && !option.disabled) {
      onSelect?.(option, clamped);
      onSubmit?.(option, clamped);
    }
  };
  const move = (delta: number) => {
    if (disabled) return;
    emitChange(Number(getValue(source) ?? 0) + delta);
  };
  const buildRows = (
    onPick: (index: number) => void,
    start = 0,
    end = normalized.length,
  ) =>
    normalized.slice(start, end).map((option, offset) => {
      const index = start + offset;
      const isSelected = (current: unknown) => Number(current ?? 0) === index;
      return h(
        "box",
        { flexDirection: "column" },
        h(
          "box",
          {
            flexDirection: "row",
            gap: 1,
            paddingX: 1,
            focusable: !disabled && !option.disabled,
            disabled: Boolean(disabled || option.disabled),
            backgroundColor: app.bind(source, (current: unknown) =>
              isSelected(current) ? "surfaceHover" : undefined,
            ),
            onPress:
              disabled || option.disabled ? undefined : () => onPick(index),
          },
          h(
            "text",
            {
              color: app.bind(source, (current: unknown) =>
                option.disabled
                  ? "muted"
                  : isSelected(current)
                    ? "primary"
                    : "muted",
              ),
            },
            app.bind(source, (current: unknown) =>
              isSelected(current) ? "▶" : " ",
            ),
          ),
          h(
            "text",
            {
              color: option.disabled
                ? "muted"
                : app.bind(source, (current: unknown) =>
                    isSelected(current) ? "primary" : "text",
                  ),
              bold: app.bind(source, (current: unknown) => isSelected(current)),
            },
            option.name,
          ),
        ),
        ...(option.description
          ? [h("text", { color: "muted" }, `  ${option.description}`)]
          : []),
      );
    });

  if (dropdown) {
    const openSignal = app.reactive(false);
    let trigger: TerminalElement | undefined;
    const { ref, ...dropdownRest } = rest;
    const listHeight =
      2 +
      normalized.reduce(
        (height, option) => height + (option.description ? 2 : 1),
        0,
      );
    const listWidth =
      2 +
      Math.max(
        0,
        ...normalized.map((option) =>
          Math.max(
            textWidth(option.name) + 4,
            option.description ? textWidth(option.description) + 2 : 0,
          ),
        ),
      );
    const visibleHeight = (height: number) =>
      Math.min(listHeight, Math.max(3, height - 1));
    return h(
      "box",
      {
        flexDirection: "column",
        position: "relative",
        focusable: !disabled,
        disabled: Boolean(disabled),
        autoFocus: props.autoFocus,
        id: props.id,
        order: props.order,
        ref: (node: TerminalElement | null) => {
          trigger = node ?? undefined;
          if (typeof ref === "function") ref(node);
          else if (ref && typeof ref === "object" && "current" in ref)
            (ref as { current: TerminalElement | null }).current = node;
        },
        onKeyDown: (event: { name?: string; preventDefault?: () => void }) => {
          if (disabled) return;
          const name = event.name;
          if (!getValue(openSignal)) {
            if (
              name === "down" ||
              name === "up" ||
              name === "return" ||
              name === "enter" ||
              name === "space"
            ) {
              event.preventDefault?.();
              openSignal(true);
            }
            return;
          }
          if (name === "up") {
            event.preventDefault?.();
            move(-1);
          } else if (name === "down") {
            event.preventDefault?.();
            move(1);
          } else if (name === "home") {
            event.preventDefault?.();
            emitChange(0);
          } else if (name === "end") {
            event.preventDefault?.();
            emitChange(normalized.length - 1);
          } else if (name === "pageup") {
            event.preventDefault?.();
            move(-5);
          } else if (name === "pagedown") {
            event.preventDefault?.();
            move(5);
          } else if (name === "return" || name === "enter") {
            event.preventDefault?.();
            emitSelect(Number(getValue(source) ?? 0));
            openSignal(false);
          } else if (name === "escape") {
            event.preventDefault?.();
            openSignal(false);
          }
        },
        ...dropdownRest,
      },
      h(
        "box",
        {
          flexDirection: "row",
          gap: 1,
          paddingX: 1,
          backgroundColor: app.bind(openSignal, (open: unknown) =>
            open ? "surfaceHover" : undefined,
          ),
          onPress: disabled ? undefined : () => openSignal((v: unknown) => !v),
        },
        h(
          "text",
          { color: "text" },
          app.bind(
            source,
            (current: unknown) => normalized[Number(current ?? 0)]?.name ?? "",
          ),
        ),
        h(
          "text",
          { color: "muted" },
          app.bind(openSignal, (open: unknown) => (open ? "▾" : "▸")),
        ),
      ),
      app.block(openSignal, (open) =>
        open
          ? h(
              "box",
              {
                position: "absolute",
                top: app.bind(app.height, (height) => {
                  const y = trigger
                    ? (app.focusManager.screenRect(trigger)?.y ?? 0)
                    : 0;
                  const available = height ?? 0;
                  const rowsHeight = visibleHeight(available);
                  return y + 1 + rowsHeight <= available
                    ? 1
                    : Math.max(-y, -rowsHeight);
                }),
                left: app.bind(app.width, (width) => {
                  const x = trigger
                    ? (app.focusManager.screenRect(trigger)?.x ?? 0)
                    : 0;
                  return Math.max(
                    -x,
                    Math.min(0, (width ?? 0) - x - listWidth),
                  );
                }),
                width: app.bind(app.width, (width) =>
                  Math.min(listWidth, width ?? listWidth),
                ),
                maxWidth: app.bind(app.width),
                height: app.bind(app.height, (height) =>
                  visibleHeight(height ?? 0),
                ),
                overflow: "hidden",
                zIndex: 100,
                flexDirection: "column",
                backgroundColor: "surface",
                border: "single",
                borderColor: "border",
              },
              app.block(app.height, (height) =>
                app.block(source, (current) => {
                  const budget = Math.max(1, visibleHeight(height ?? 0) - 2);
                  const selected = Math.max(
                    0,
                    Math.min(normalized.length - 1, Number(current ?? 0)),
                  );
                  let start = 0;
                  let used = 0;
                  for (let i = 0; i <= selected; i++)
                    used += normalized[i]?.description ? 2 : 1;
                  while (start < selected && used > budget) {
                    used -= normalized[start]?.description ? 2 : 1;
                    start++;
                  }
                  let end = selected + 1;
                  while (end < normalized.length) {
                    const rowHeight = normalized[end]?.description ? 2 : 1;
                    if (used + rowHeight > budget) break;
                    used += rowHeight;
                    end++;
                  }
                  return h(
                    "box",
                    { flexDirection: "column" },
                    ...buildRows(
                      (index) => {
                        emitSelect(index);
                        openSignal(false);
                      },
                      start,
                      end,
                    ),
                  );
                }),
              ),
            )
          : null,
      ),
    );
  }

  return h(
    "box",
    {
      flexDirection: "column",
      focusable: !disabled,
      disabled: Boolean(disabled),
      autoFocus: props.autoFocus,
      id: props.id,
      order: props.order,
      onKeyDown: (event: { name?: string; preventDefault?: () => void }) => {
        if (disabled) return;
        const name = event.name;
        if (name === "up") {
          event.preventDefault?.();
          move(-1);
        } else if (name === "down") {
          event.preventDefault?.();
          move(1);
        } else if (name === "home") {
          event.preventDefault?.();
          emitChange(0);
        } else if (name === "end") {
          event.preventDefault?.();
          emitChange(normalized.length - 1);
        } else if (name === "pageup") {
          event.preventDefault?.();
          move(-5);
        } else if (name === "pagedown") {
          event.preventDefault?.();
          move(5);
        } else if (name === "return" || name === "enter") {
          event.preventDefault?.();
          emitSelect(Number(getValue(source) ?? 0));
        }
      },
      ...rest,
    },
    ...buildRows((index) => emitSelect(index)),
  );
};

export const List: Component<SelectProps> = (props) => {
  const { options, items, ...rest } = props as SelectProps & {
    items?: (SelectOption | string)[];
  };
  return Select({ ...rest, options: options ?? items ?? [] });
};

export interface MultiselectProps extends LooseProps {
  options?: (SelectOption | string)[];
  value?: unknown[] | ReadableSignal<unknown[]>;
  defaultValue?: unknown[];
  onChange?: (values: unknown[]) => void;
  label?: string;
  disabled?: boolean;
}

export const Multiselect: Component<MultiselectProps> = (props) => {
  const app = getApp();
  const {
    options = [],
    value,
    defaultValue,
    onChange,
    label,
    disabled,
    ...rest
  } = props;
  const normalized: SelectOption[] = options.map((option) =>
    typeof option === "string" ? { label: option, value: option } : option,
  );
  const controlled = isSignalLike(value);
  const initial = controlled
    ? getValue(value as ReadableSignal<unknown[]>)
    : (value ?? defaultValue ?? []);
  const local = app.reactive<unknown[]>([...(initial ?? [])]);
  const source = controlled ? (value as ReadableSignal<unknown[]>) : local;
  const toggle = (optionValue: unknown) => {
    if (disabled) return;
    const current = [...(getValue(source) ?? [])];
    const index = current.findIndex((item) => Object.is(item, optionValue));
    const next =
      index >= 0 ? current.toSpliced(index, 1) : [...current, optionValue];
    if (controlled) {
      tryWriteSignal(source, next);
    } else local(next);
    onChange?.(next);
  };
  const rows = normalized.map((option) => {
    const optionValue = option.value ?? option.label ?? option.name;
    const matches = (current: unknown) =>
      (Array.isArray(current) ? current : []).some((item) =>
        Object.is(item, optionValue),
      );
    return h(
      "box",
      {
        flexDirection: "row",
        gap: 1,
        focusable: !disabled,
        disabled: Boolean(disabled),
        onPress: () => toggle(optionValue),
      },
      h(
        "text",
        {
          color: app.bind(source, (current) =>
            matches(current) ? "success" : "muted",
          ),
        },
        app.bind(source, (current) => (matches(current) ? "☑" : "☐")),
      ),
      h("text", null, String(option.label ?? option.name ?? optionValue)),
    );
  });
  return h(
    "box",
    { flexDirection: "column", ...rest },
    ...(label ? [h("text", { color: "muted", bold: true }, label)] : []),
    ...rows,
  );
};

export interface SliderProps extends LooseProps {
  value?: number | ReadableSignal<number>;
  min?: number;
  max?: number;
  step?: number;
  orientation?: "horizontal" | "vertical";
  onChange?: (value: number) => void;
  onInput?: (value: number) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  id?: string;
  order?: number;
  [key: string]: unknown;
}

export const Slider: Component<SliderProps> = (props) => {
  const app = getApp();
  const {
    value,
    min = 0,
    max = 100,
    step = 1,
    orientation = "horizontal",
    onChange,
    onInput,
    disabled,
    autoFocus,
    id,
    group,
    order,
    ...rest
  } = props;
  const blocked = disabled === true;
  const controlled = isSignalLike<number>(value);
  const local = app.reactive(
    controlled
      ? Number(getValue(value as ReadableSignal<number>)) || 0
      : Number(value) || 0,
  );
  const source = controlled ? (value as ReadableSignal<number>) : local;
  const clampStep = (next: number) => {
    const snapped = step > 0 ? Math.round(next / step) * step : next;
    return Math.max(min, Math.min(max, snapped));
  };
  const emit = (next: number) => {
    if (blocked) return;
    const clamped = clampStep(next);
    if (controlled) {
      try {
        tryWriteSignal(source, clamped);
      } catch {
        /* derived */
      }
    } else local(clamped);
    onChange?.(clamped);
    onInput?.(clamped);
  };
  const current = () => Number(getValue(source) ?? 0) || 0;
  return h(
    "box",
    {
      focusable: !blocked,
      disabled: blocked,
      ...(autoFocus !== undefined ? { autoFocus } : {}),
      ...(id !== undefined ? { id } : {}),
      ...(group !== undefined ? { group } : {}),
      ...(order !== undefined ? { order } : {}),
      onKeyDown: (event: { name?: string; preventDefault?: () => void }) => {
        if (blocked) return;
        const name = event.name;
        if (name === "right" || name === "up") {
          event.preventDefault?.();
          emit(current() + step);
        } else if (name === "left" || name === "down") {
          event.preventDefault?.();
          emit(current() - step);
        } else if (name === "home") {
          event.preventDefault?.();
          emit(min);
        } else if (name === "end") {
          event.preventDefault?.();
          emit(max);
        } else if (name === "pageup") {
          event.preventDefault?.();
          emit(current() + step * 10);
        } else if (name === "pagedown") {
          event.preventDefault?.();
          emit(current() - step * 10);
        }
      },
    },
    h("slider", {
      orientation,
      min,
      max,
      height: orientation === "horizontal" ? 1 : (props.height ?? 6),
      width: orientation === "vertical" ? 1 : (props.width ?? "100%"),
      ...stripUndefined(rest),
      ...(value !== undefined ? { value: maybeBindValue(value) } : {}),
      onChange: (next: number) => {
        if (blocked) return;
        if (!controlled) local(next);
        onChange?.(next);
        onInput?.(next);
      },
    }),
  );
};

export interface TabsProps extends LooseProps {
  options?: (SelectOption | string)[];
  value?: number | ReadableSignal<number>;
  selectedIndex?: number | ReadableSignal<number>;
  onChange?: (option: unknown, index: number) => void;
  onSelect?: (option: unknown, index: number) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  id?: string;
  order?: number;
  [key: string]: unknown;
}

export const Tabs: Component<TabsProps> = (props) => {
  const app = getApp();
  const {
    options = [],
    value,
    selectedIndex,
    onChange,
    onSelect,
    disabled,
    ...rest
  } = props;
  const normalized = normalizeSelectOptions(options);
  const controlledIndex =
    isSignalLike<number>(selectedIndex) || isSignalLike<number>(value);
  const initialIndex = (() => {
    const raw = selectedIndex ?? value;
    if (isSignalLike<number>(raw))
      return Number(getValue(raw as ReadableSignal<number>)) || 0;
    return typeof raw === "number" ? raw : 0;
  })();
  const local = app.reactive(initialIndex);
  const source = controlledIndex
    ? ((selectedIndex ?? value) as ReadableSignal<number>)
    : local;
  const emitChange = (next: number) => {
    const current = Number(getValue(source) ?? 0);
    const clamped = skipDisabled(normalized, current, next);
    if (clamped !== current) {
      if (controlledIndex) {
        try {
          tryWriteSignal(source, clamped);
        } catch {
          /* derived */
        }
      } else local(clamped);
      onChange?.(normalized[clamped], clamped);
    }
    return clamped;
  };
  const emitSelect = (next: number) => {
    const clamped = emitChange(next);
    const option = normalized[clamped];
    if (option && !option.disabled) onSelect?.(option, clamped);
  };
  return h(
    "box",
    {
      flexDirection: "column",
      focusable: !disabled,
      disabled: Boolean(disabled),
      autoFocus: props.autoFocus,
      id: props.id,
      onKeyDown: (event: { name?: string; preventDefault?: () => void }) => {
        if (disabled) return;
        const name = event.name;
        if (name === "left") {
          event.preventDefault?.();
          emitChange(Number(getValue(source) ?? 0) - 1);
        } else if (name === "right") {
          event.preventDefault?.();
          emitChange(Number(getValue(source) ?? 0) + 1);
        } else if (name === "home") {
          event.preventDefault?.();
          emitChange(0);
        } else if (name === "end") {
          event.preventDefault?.();
          emitChange(normalized.length - 1);
        } else if (name === "return" || name === "enter") {
          event.preventDefault?.();
          emitSelect(Number(getValue(source) ?? 0));
        }
      },
      ...rest,
    },
    h(
      "box",
      { flexDirection: "row", gap: 2 },
      ...normalized.map((option, index) => {
        const isSelected = (current: unknown) => Number(current ?? 0) === index;
        return h(
          "box",
          {
            focusable: !disabled && !option.disabled,
            disabled: Boolean(disabled || option.disabled),
            onPress:
              disabled || option.disabled ? undefined : () => emitSelect(index),
          },
          h(
            "text",
            {
              color: option.disabled
                ? "muted"
                : app.bind(source, (current: unknown) =>
                    isSelected(current) ? "primary" : "muted",
                  ),
              bold: app.bind(source, (current: unknown) => isSelected(current)),
              underline: app.bind(source, (current: unknown) =>
                isSelected(current),
              ),
            },
            option.name,
          ),
        );
      }),
    ),
    app.block(source, (current) => {
      const option = normalized[Number(current ?? 0)];
      return option?.description
        ? h("text", { color: "muted" }, option.description)
        : h("box", { height: 1 });
    }),
  );
};

export interface TreeNode {
  label?: string;
  name?: string;
  value?: unknown;
  children?: TreeNode[];
  disabled?: boolean;
}

export interface TreeProps extends LooseProps {
  data?: TreeNode[];
  nodes?: TreeNode[];
  onSelect?: (node: TreeNode, path: number[]) => void;
  onToggle?: (node: TreeNode, expanded: boolean) => void;
  selected?: unknown;
  disabled?: boolean;
  id?: string;
  order?: number;
}

export const Tree: Component<TreeProps> = (props) => {
  const app = getApp();
  const { data, nodes, onSelect, onToggle, selected, disabled, ...rest } =
    props;
  const roots = data ?? nodes ?? [];
  const expanded = app.reactive<Set<string>>(new Set());
  const renderNodes = (
    list: TreeNode[],
    path: number[],
    depth: number,
    keyPrefix: string,
  ): Child[] => {
    const out: Child[] = [];
    for (let index = 0; index < list.length; index++) {
      const node = list[index]!;
      const nodePath = [...path, index];
      const key = `${keyPrefix}/${index}`;
      const hasChildren = Boolean(node.children && node.children.length > 0);
      const isOpen = (getValue(expanded) ?? new Set()).has(key);
      const label = node.label ?? node.name ?? String(node.value ?? "");
      out.push(
        h(
          "box",
          {
            flexDirection: "row",
            gap: 1,
            focusable: !disabled && !node.disabled,
            disabled: Boolean(disabled || node.disabled),
            onPress: () => {
              if (hasChildren) {
                const next = new Set(getValue(expanded) ?? new Set());
                if (next.has(key)) next.delete(key);
                else next.add(key);
                expanded(next);
                onToggle?.(node, next.has(key));
              }
              onSelect?.(node, nodePath);
            },
          },
          h(
            "text",
            null,
            `${" ".repeat(depth * 2)}${hasChildren ? (isOpen ? "▾" : "▸") : "•"}`,
          ),
          h(
            "text",
            {
              color:
                selected !== undefined && Object.is(selected, node.value)
                  ? "primary"
                  : undefined,
            },
            label,
          ),
        ),
      );
      if (hasChildren && isOpen) {
        out.push(...renderNodes(node.children!, nodePath, depth + 1, key));
      }
    }
    return out;
  };
  return h(
    "box",
    { flexDirection: "column", ...rest },
    app.block(expanded, () => renderNodes(roots, [], 0, "root")),
  );
};

registerComponent("button", Button);
registerComponent("checkbox", Checkbox);
registerComponent("radio", Radio);
registerComponent("radiogroup", RadioGroup);
registerComponent("switch", Switch);
registerComponent("multiselect", Multiselect);
registerComponent("password", Password);
registerComponent("list", List);
registerComponent("tree", Tree);
registerComponent("select", Select);
registerComponent("tabs", Tabs);
