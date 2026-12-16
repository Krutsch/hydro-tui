import type { StyleProps, TerminalCapabilities, Theme } from "../types.js";
import { resolveStyle } from "./styles.js";

export type VariantMap = Record<string, StyleProps>;
export type VariantStates =
  "hover" | "focus" | "pressed" | "active" | "disabled";

export interface VariantDefinition {
  base?: StyleProps;
  variants?: VariantMap;
  defaultVariant?: string;
  sizes?: Record<string, StyleProps>;
  defaultSize?: string;
  states?: Partial<Record<VariantStates, StyleProps>>;
}

export interface ResolvedVariantProps {
  variant?: string;
  size?: string;
}

/**
 * Define a reusable component style recipe. The returned helper resolves a
 * variant/size and state combination into concrete StyleProps for the app theme.
 */
export function defineVariants(definition: VariantDefinition) {
  const base = definition.base ?? {};
  const states = definition.states ?? {};
  function resolve(options: {
    variant?: string;
    size?: string;
    theme: Theme;
    capabilities?: TerminalCapabilities | { colorMode?: string };
    props?: StyleProps;
  }): StyleProps {
    const variantName = options.variant ?? definition.defaultVariant;
    const sizeName = options.size ?? definition.defaultSize;
    const variant = variantName
      ? definition.variants?.[variantName]
      : undefined;
    const size = sizeName ? definition.sizes?.[sizeName] : undefined;
    const merged: StyleProps = {
      ...base,
      ...(variant ?? {}),
      ...(size ?? {}),
      ...(options.props ?? {}),
    };
    const resolved = resolveStyle(merged, options.theme, options.capabilities);
    if (states.hover)
      resolved.hover = resolveStyle(
        { ...states.hover, ...(resolved.hover as StyleProps | undefined) },
        options.theme,
        options.capabilities,
      );
    if (states.focus)
      resolved.focus = resolveStyle(
        { ...states.focus, ...(resolved.focus as StyleProps | undefined) },
        options.theme,
        options.capabilities,
      );
    if (states.pressed)
      resolved.pressed = resolveStyle(
        { ...states.pressed, ...(resolved.pressed as StyleProps | undefined) },
        options.theme,
        options.capabilities,
      );
    if (states.active)
      resolved.active = resolveStyle(
        { ...states.active, ...(resolved.active as StyleProps | undefined) },
        options.theme,
        options.capabilities,
      );
    if (states.disabled) resolved.disabled = true;
    return resolved;
  }
  return { ...definition, resolve };
}
