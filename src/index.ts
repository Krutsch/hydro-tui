export {
  createApp,
  createAppInternal,
  createTestAppInternal,
  activeApp,
  normalizeCombo,
  eventKey,
  type InternalApp,
} from "./app.js";
export { reactive, getValue, unset } from "hydro-js/renderer";
export {
  h,
  Fragment,
  jsx,
  jsxs,
  jsxDEV,
  createH,
  normalizedChildren,
  type Component,
} from "./jsx.js";
export {
  getCurrentApp,
  getAmbientApp,
  requireApp,
  getNodeApp,
  getHostForApp,
} from "./context.js";
export type * from "./types.js";

export * from "./styling/theme.js";
export * from "./styling/styles.js";
export * from "./styling/colors.js";
export { defineVariants } from "./styling/variants.js";

export * from "./motion/index.js";
export * from "./components/index.js";

export { createRenderer } from "hydro-js/renderer";
export type { RendererHost } from "hydro-js/renderer";
export { OpenTUIBackend } from "./backend/opentui/adapter.js";
export { createTerminalHost, type TerminalHost } from "./renderer/host.js";
export { renderToString } from "./plain.js";
