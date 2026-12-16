import type { InternalApp } from "./app.js";
import type { AppOptions, Child } from "./types.js";

function frameText(frame: string): string {
  return frame
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trimEnd();
}

/** Render a single frame without terminal control sequences. */
export async function renderToString(
  build: (app: InternalApp) => Child,
  options: AppOptions = {},
): Promise<string> {
  const { createTestApp } = await import("./testing/index.js");
  const app = await createTestApp({
    ...options,
    width: typeof options.width === "number" ? options.width : 80,
    height: typeof options.height === "number" ? options.height : 24,
    motion: { ...options.motion, reducedMotion: true },
    colorMode: "none",
  });
  try {
    app.mount(() => build(app));
    await app.flush();
    return frameText(app.text());
  } finally {
    await app.dispose();
  }
}

/** A noninteractive app emits its first frame and exits. */
export async function createPlainApp(
  options: AppOptions,
): Promise<InternalApp> {
  const { createTestApp } = await import("./testing/index.js");
  const app = await createTestApp({
    ...options,
    width: typeof options.width === "number" ? options.width : 80,
    height: typeof options.height === "number" ? options.height : 24,
    motion: { ...options.motion, reducedMotion: true },
    colorMode: "none",
  });
  const mount = app.mount.bind(app);
  const exit = app.exit.bind(app);
  const dispose = app.dispose.bind(app);
  let pending = false;
  let exitCode = 0;
  let exitRequested = false;
  let mounted = false;
  let finished = false;
  const finish = async () => {
    try {
      if (mounted) {
        await app.flush();
        const text = frameText(app.text());
        if (text) process.stdout.write(`${text}\n`);
      }
    } catch (error) {
      exitCode = 1;
      throw error;
    } finally {
      try {
        exit(exitCode);
      } finally {
        await app.dispose();
      }
    }
  };
  const schedule = () => {
    if (pending || finished) return;
    pending = true;
    setImmediate(() => {
      if (finished) return;
      finished = true;
      void finish().catch((error: unknown) => {
        process.exitCode = 1;
        console.error("hydro-tui: plain output failed:", error);
      });
    });
  };
  app.exit = (code = 0) => {
    if (!exitRequested) {
      exitRequested = true;
      exitCode = code;
    }
    schedule();
  };
  app.mount = (build) => {
    const unmount = mount(build);
    mounted = true;
    schedule();
    return unmount;
  };
  app.dispose = async () => {
    finished = true;
    await dispose();
  };
  return app;
}
