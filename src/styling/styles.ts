import type { StyleContext, StyleProps, Theme } from "../types.js";
import { resolveColor } from "./colors.js";

const COLOR_PROPS = new Set([
  "color",
  "fg",
  "bg",
  "backgroundColor",
  "borderColor",
  "focusedBorderColor",
  "titleColor",
  "textColor",
  "focusedTextColor",
  "focusedBackgroundColor",
  "selectedBackgroundColor",
  "selectedTextColor",
  "descriptionColor",
  "selectedDescriptionColor",
  "placeholderColor",
]);

const BORDER_ALIASES: Record<string, string> = {
  single: "single",
  double: "double",
  rounded: "rounded",
  round: "rounded",
  bold: "heavy",
  heavy: "heavy",
  dashed: "dashed",
  dotted: "dotted",
  none: "none",
  classic: "single",
};

export function resolveStyle(
  props: StyleProps,
  theme: Theme,
  capabilities?: { colorMode?: string },
): StyleProps {
  const resolved: StyleProps = {};
  for (const [key, raw] of Object.entries(props)) {
    let value = raw;
    const colorKey = COLOR_PROPS.has(key) || /(?:color)$/i.test(key);
    if (colorKey && typeof value === "string")
      value = resolveColor(value, theme.colors);
    if (
      key === "border" &&
      typeof value === "string" &&
      value !== "none" &&
      !Array.isArray(value)
    ) {
      value = BORDER_ALIASES[value] ?? value;
    }
    if (key === "border" && value === true) value = theme.border;
    if (key === "borderColor" && value === undefined)
      value = resolveColor(
        theme.borderColor ?? theme.colors.border ?? "gray",
        theme.colors,
      );
    if (
      key === "hover" ||
      key === "focus" ||
      key === "pressed" ||
      key === "active"
    ) {
      value =
        value && typeof value === "object"
          ? resolveStyle(value as StyleProps, theme, capabilities)
          : value;
    }
    if (key === "variant" && typeof value === "string") {
      // Variant resolves to semantic colors; direct props still win.
      const isButton =
        props.backgroundColor === undefined && props.borderColor === undefined;
      if (!resolved.color)
        resolved.color = resolveColor(value, theme.colors) as
          string | undefined;
      if (isButton && !resolved.borderColor)
        resolved.borderColor = resolveColor(value, theme.colors) as
          string | undefined;
    }
    resolved[key] = value;
  }
  if (capabilities?.colorMode === "none") {
    for (const key of COLOR_PROPS) if (key in resolved) delete resolved[key];
  }
  return resolved;
}

export function resolveStyleWithContext(
  props: StyleProps,
  ctx: StyleContext,
): StyleProps {
  return resolveStyle(props, ctx.theme, ctx.capabilities);
}

/** Compose base styles with conditional hover/focus/pressed/disabled styles. */
export function stateStyles(
  base: StyleProps,
  state: {
    hover?: boolean;
    focused?: boolean;
    pressed?: boolean;
    disabled?: boolean;
  },
): StyleProps {
  let result: StyleProps = { ...base };
  if (state.hover && base.hover) result = { ...result, ...base.hover };
  if (state.focused && base.focus) result = { ...result, ...base.focus };
  if (state.pressed && base.pressed) result = { ...result, ...base.pressed };
  if (state.disabled) {
    result.opacity = 0.5;
    result.selectable = false;
    result.disabled = true;
  }
  delete result.hover;
  delete result.focus;
  delete result.pressed;
  delete result.active;
  delete result.animate;
  delete result.transition;
  delete result.enter;
  delete result.exit;
  return result;
}

export const stylePropertyNames = new Set([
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
  "border",
  "borderStyle",
  "borderColor",
  "focusedBorderColor",
  "backgroundColor",
  "color",
  "fg",
  "bg",
  "bold",
  "dim",
  "italic",
  "underline",
  "strikethrough",
  "blink",
  "inverse",
  "hidden",
  "opacity",
  "translateX",
  "translateY",
  "zIndex",
  "visible",
  "title",
  "titleColor",
  "titleAlignment",
  "bottomTitle",
  "bottomTitleAlignment",
  "textAlign",
  "wrapMode",
  "truncate",
  "selectable",
  "focusable",
  "layoutMode",
  "aspectRatio",
  "boxSizing",
  "animationFps",
]);

export const styleAlias: Record<string, string> = {
  bg: "backgroundColor",
  fg: "color",
  textColor: "color",
  background: "backgroundColor",
  flexible: "flexGrow",
  className: "class",
  key: "key",
};

export function mergeStyles(
  ...styles: (StyleProps | undefined | null | false)[]
): StyleProps {
  return Object.assign({}, ...styles.filter(Boolean));
}
