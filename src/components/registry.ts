import type { Component, LooseProps } from "../types.js";

const builtinComponents = new Map<string, Component<LooseProps>>();

/** Register a lowercase JSX tag as a built-in composite component. */
export function registerComponent(
  name: string,
  component: Component<LooseProps>,
): void {
  builtinComponents.set(name, component);
}

export function resolveComponent(
  name: string,
): Component<LooseProps> | undefined {
  return builtinComponents.get(name);
}

export function registeredComponentNames(): string[] {
  return [...builtinComponents.keys()];
}
