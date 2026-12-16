import { requireApp } from "./context.js";
import type { Child, Component, LooseProps } from "./types.js";

export function Fragment({ children }: { children?: Child }): Child {
  return children;
}

function normalizeChildren(children: unknown[]): Child | Child[] | undefined {
  if (children.length === 0) return undefined;
  if (children.length === 1) return children[0] as Child;
  return children as Child[];
}

/** Classic JSX factory. Use with `jsxFactory: "h"` (import { h } from "hydro-tui"). */
export function h(
  tag: string | symbol | Component<LooseProps>,
  props?: Record<string, unknown> | null,
  ...children: unknown[]
): Child {
  const app = requireApp();
  return app.h(tag, props, ...(children as Child[]));
}

export function createH(app: import("./types.js").App) {
  return function jsxH(
    tag: string | symbol | Component<LooseProps>,
    props?: Record<string, unknown> | null,
    ...children: unknown[]
  ): Child {
    if (tag === Fragment || tag === Symbol.for("hydro-tui.Fragment")) {
      if (children.length === 0) return props?.children as Child;
      return normalizeChildren(children)!;
    }
    return app.h(tag, props, ...(children as Child[]));
  };
}

// Automatic JSX runtime helpers operate on the currently building app.
export function jsx(
  type: string | symbol | Component<LooseProps>,
  props: Record<string, unknown> | null,
  key?: unknown,
): Child {
  const children = props?.children;
  const { children: _c, ...rest } = props ?? {};
  if (key !== undefined) rest.key = key;
  return h(
    type,
    rest,
    ...(Array.isArray(children)
      ? children
      : children === undefined
        ? []
        : [children]),
  );
}
export const jsxs = jsx;
export const jsxDEV = jsx;

export function normalizedChildren(
  children: unknown[],
): Child | Child[] | undefined {
  return normalizeChildren(children);
}

export type { Component };

declare global {
  namespace JSX {
    type Element = Child;
    interface ElementChildrenAttribute {
      children: unknown;
    }
    interface IntrinsicAttributes {
      key?: string | number;
    }
    type TagProps = Record<string, unknown>;
    interface IntrinsicElements {
      box: TagProps;
      text: TagProps;
      span: TagProps;
      row: TagProps;
      column: TagProps;
      stack: TagProps;
      spacer: TagProps;
      divider: TagProps;
      scrollbox: TagProps;
      static: TagProps;
      input: TagProps;
      textarea: TagProps;
      password: TagProps;
      select: TagProps;
      list: TagProps;
      tree: TagProps;
      tabs: TagProps;
      slider: TagProps;
      button: TagProps;
      checkbox: TagProps;
      radio: TagProps;
      switch: TagProps;
      multiselect: TagProps;
      table: TagProps;
      spinner: TagProps;
      progress: TagProps;
      badge: TagProps;
      alert: TagProps;
      toast: TagProps;
      tooltip: TagProps;
      skeleton: TagProps;
      modal: TagProps;
      drawer: TagProps;
      sidebar: TagProps;
      header: TagProps;
      footer: TagProps;
      appshell: TagProps;
      commandpalette: TagProps;
      contextmenu: TagProps;
      breadcrumbs: TagProps;
      wizard: TagProps;
      splitpane: TagProps;
      screenmanager: TagProps;
      markdown: TagProps;
      code: TagProps;
      diff: TagProps;
      logviewer: TagProps;
      jsoninspector: TagProps;
      virtuallist: TagProps;
      filetree: TagProps;
      streamingtext: TagProps;
      outputpanel: TagProps;
      sparkline: TagProps;
      barchart: TagProps;
      linechart: TagProps;
      gauge: TagProps;
      heatmap: TagProps;
      braille: TagProps;
      ascii: TagProps;
      image: TagProps;
      gradient: TagProps;
      canvas: TagProps;
      label: TagProps;
      strong: TagProps;
      em: TagProps;
      b: TagProps;
      i: TagProps;
      u: TagProps;
      small: TagProps;
      mark: TagProps;
      screen: TagProps;
      center: TagProps;
      overlay: TagProps;
      framebuffer: TagProps;
      [tag: string]: TagProps;
    }
  }
}
