import type { App, TerminalNode } from "./types.js";
import type { TerminalHost } from "./renderer/host.js";

let currentApp: App | undefined;
let ambientApp: App | undefined;
const nodeApps = new WeakMap<object, App>();
const appHosts = new WeakMap<object, TerminalHost>();

export function getCurrentApp(): App | undefined {
  return currentApp;
}
export function getAmbientApp(): App | undefined {
  return ambientApp;
}
export function setAmbientApp(app: App | undefined): void {
  ambientApp = app;
}

export function runWithApp<Value>(app: App, action: () => Value): Value {
  const previous = currentApp;
  currentApp = app;
  try {
    return action();
  } finally {
    currentApp = previous;
  }
}

export function requireApp(): App {
  const app = currentApp ?? ambientApp;
  if (!app) {
    throw new Error(
      "No active hydro-tui application. Use JSX inside app.mount()/block() or create a component called during a build.",
    );
  }
  return app;
}

export function registerNodeApp(node: TerminalNode, app: App): void {
  nodeApps.set(node, app);
}

export function getNodeApp(node: TerminalNode): App | undefined {
  return nodeApps.get(node);
}

export function registerAppHost(app: App, host: TerminalHost): void {
  appHosts.set(app, host);
}

export function getHostForApp(app: App): TerminalHost | undefined {
  return appHosts.get(app);
}
