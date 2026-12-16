import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createApp,
  h,
  reactive,
  getValue,
  Button,
  Link,
  MarkupText,
  OpenTUIBackend,
  renderToString,
  type TerminalElement,
} from "hydro-tui";
import {
  createTestApp,
  createTestRenderer,
  ManualClock,
} from "hydro-tui/testing";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

test("terminal backend renders on demand and keeps a live loop only during motion", async () => {
  const clock = new ManualClock();
  const testRenderer = await createTestRenderer({
    width: 20,
    height: 4,
    clock,
  });
  const backend = new OpenTUIBackend(testRenderer.renderer);
  try {
    backend.start();
    assert.equal(testRenderer.renderer.isRunning, false);
    await testRenderer.renderOnce();

    let ticks = 0;
    const stop = backend.onFrame(
      () => ticks++,
      () => true,
      30,
    );
    assert.equal(testRenderer.renderer.isRunning, true);
    assert.equal(testRenderer.renderer.liveRequestCount, 1);
    clock.advance(40);
    await testRenderer.renderOnce();
    assert.ok(ticks > 0);

    stop();
    assert.equal(testRenderer.renderer.liveRequestCount, 0);
    assert.equal(testRenderer.renderer.isRunning, false);
  } finally {
    backend.destroy();
    await testRenderer.dispose();
  }
});

test("custom renderers keep their frame rate and render updates after motion ends", async () => {
  const clock = new ManualClock();
  const testRenderer = await createTestRenderer({
    width: 20,
    height: 4,
    clock,
    maxFps: 120,
  });
  const app = await createApp({ renderer: testRenderer.renderer, maxFps: 10 });
  try {
    assert.equal(testRenderer.renderer.maxFps, 120);
    const text = reactive("before");
    app.mount(() => h("text", null, app.bind(text)));
    await testRenderer.renderOnce();
    assert.match(testRenderer.captureCharFrame(), /before/);

    const state = { x: 0 };
    app.motion.animate(state, { x: 1 }, { duration: 50, easing: "linear" });
    clock.advance(100);
    await testRenderer.renderOnce();
    assert.equal(state.x, 1);
    assert.equal(testRenderer.renderer.isRunning, false);

    text("after");
    await Promise.resolve();
    await testRenderer.renderOnce();
    assert.match(testRenderer.captureCharFrame(), /after/);
  } finally {
    app.dispose();
    await testRenderer.dispose();
  }
});

test("focus styles apply without base properties and reset on blur", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    let node: TerminalElement | undefined;
    app.mount(() =>
      h("box", {
        id: "styled",
        focusable: true,
        focus: { backgroundColor: "#ff0000" },
        ref: (value: TerminalElement | null) => {
          node = value ?? undefined;
        },
      }),
    );
    await app.flush();
    assert.ok(node);
    app.focus.set("styled");
    await app.flush();
    assert.equal(app.host.readValues(node).backgroundColor, "#ff0000");
    app.focus.clear();
    await app.flush();
    assert.equal(app.host.readValues(node).backgroundColor, undefined);
  } finally {
    await app.dispose();
  }
});

test("theme changes restyle properties present only in focused styles", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    let node: TerminalElement | undefined;
    app.mount(() =>
      h("box", {
        id: "styled",
        focusable: true,
        focus: { backgroundColor: "primary" },
        ref: (value: TerminalElement | null) => {
          node = value ?? undefined;
        },
      }),
    );
    await app.flush();
    assert.ok(node);
    app.focus.set("styled");
    await app.flush();
    assert.equal(
      app.host.readValues(node).backgroundColor,
      app.theme.get().colors.primary,
    );
    app.theme.set("light");
    assert.equal(
      app.host.readValues(node).backgroundColor,
      app.theme.get().colors.primary,
    );
  } finally {
    await app.dispose();
  }
});

test("renderToString renders a trimmed frame with bindings and no control sequences", async () => {
  const result = await renderToString(
    (app) => {
      const value = reactive("snapshot");
      return h(
        "box",
        { flexDirection: "column" },
        h("text", null, "Title"),
        h("text", null, app.bind(value)),
      );
    },
    { width: 20, height: 5 },
  );
  assert.equal(result, "Title\nsnapshot");
});

test("piped apps print a plain frame and exit without waiting for input", async () => {
  const run = promisify(execFile);
  const automatic = await run(
    "node",
    [
      "--input-type=module",
      "-e",
      `
    import { createApp, h, reactive } from "hydro-tui";
    const app = await createApp({ width: 20, height: 4 });
    const value = reactive("first");
    app.mount(() => h("text", null, app.bind(value)));
    value("updated");
    await app.readExit();
  `,
    ],
    { timeout: 10000 },
  );
  assert.equal(automatic.stdout, "updated\n");
  const { stdout, stderr } = await run(
    "node",
    [
      "--input-type=module",
      "-e",
      `
    import { createApp, h } from "hydro-tui";
    const app = await createApp({ width: 20, height: 4 });
    app.mount(() => h("text", null, "piped"));
    app.exit(7);
    app.exit(9);
    console.error("exit=" + await app.readExit());
  `,
    ],
    { timeout: 10000 },
  );
  assert.equal(stdout, "piped\n");
  assert.match(stderr, /exit=7/);
  const disposed = await run(
    "node",
    [
      "--input-type=module",
      "-e",
      `
    import { createApp, h } from "hydro-tui";
    const app = await createApp();
    app.mount(() => h("text", null, "not printed"));
    await app.dispose();
    await new Promise(resolve => setImmediate(resolve));
  `,
    ],
    { timeout: 10000 },
  );
  assert.equal(disposed.stdout, "");
  assert.doesNotMatch(disposed.stderr, /plain output failed/);
});

test("Link creates a native hyperlink and rejects terminal control characters", async () => {
  const app = await createTestApp({ width: 30, height: 4 });
  try {
    app.mount(() =>
      h("text", null, h(Link, { href: "https://example.com" }, "example")),
    );
    await app.flush();
    assert.match(app.text(), /example/);
    assert.notEqual(app.renderer.getLinkIdAt(1, 0), 0);
    assert.throws(
      () => app.h(Link, { href: "https://example.com/\x1b]0;bad" }),
      /href/,
    );
  } finally {
    await app.dispose();
  }
});

test("MarkupText renders styled segments and leaves invalid markup literal", async () => {
  const app = await createTestApp({ width: 60, height: 4 });
  try {
    const content = reactive("A [red](fg:red,mod:bold) [bad](mod:nope)");
    app.mount(() => h(MarkupText, { content }));
    await app.flush();
    assert.match(app.text(), /A red \[bad\]\(mod:nope\)/);
    const spans = app.testRenderer.captureSpans().lines[0]!.spans;
    assert.ok(
      spans.some((span) => span.text.includes("red") && span.attributes !== 0),
    );
    content("[next](fg:green)");
    await app.flush();
    assert.match(app.text(), /next/);
    assert.doesNotMatch(app.text(), /red/);
  } finally {
    await app.dispose();
  }
});

test("mounts and renders text with reactive updates", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const count = reactive(0);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", border: "rounded", padding: 1 },
        h("text", { bold: true, color: "cyan" }, "Counter"),
        h("text", null, "Count: ", app.bind(count)),
      ),
    );
    await app.flush();
    assert.match(app.text(), /Count: 0/);
    count(3);
    await app.flush();
    assert.match(app.text(), /Count: 3/);
    assert.match(app.text(), /Counter/);
  } finally {
    await app.dispose();
  }
});

test("inline spans render styled text inside text", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    app.mount(() =>
      h(
        "text",
        null,
        h("span", { color: "green", bold: true }, "styled"),
        " plain",
      ),
    );
    await app.flush();
    assert.match(app.text(), /styled plain/);
  } finally {
    await app.dispose();
  }
});

test("reactive property binding updates only the target property", async () => {
  const app = await createTestApp({ width: 30, height: 8 });
  try {
    const wide = reactive(false);
    app.mount(() =>
      h(
        "box",
        {
          width: app.bind(wide, (v) => (v ? 20 : 8)),
          height: 3,
          border: "rounded",
        },
        h("text", null, "panel"),
      ),
    );
    await app.flush();
    const first = (app.text().split("\n")[0] ?? "").trimEnd();
    wide(true);
    await app.flush();
    const second = (app.text().split("\n")[0] ?? "").trimEnd();
    assert.ok(
      second.length > first.length,
      `expected wider frame: "${second}" vs "${first}"`,
    );
  } finally {
    await app.dispose();
  }
});

test("conditional block preserves order and toggles branches", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const show = reactive(true);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h("text", null, "before"),
        app.block(show, (v) =>
          v ? h("text", null, "MIDDLE") : h("text", null, "hidden-branch"),
        ),
        h("text", null, "after"),
      ),
    );
    await app.flush();
    let frame = app.text();
    assert.match(frame, /before[\s\S]*MIDDLE[\s\S]*after/);
    show(false);
    await app.flush();
    frame = app.text();
    assert.match(frame, /before[\s\S]*hidden-branch[\s\S]*after/);
    assert.doesNotMatch(frame, /MIDDLE/);
    show(true);
    await app.flush();
    assert.match(app.text(), /MIDDLE/);
  } finally {
    await app.dispose();
  }
});

test("unicode and emoji render", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    app.mount(() => h("text", null, "你好世界 😀 café"));
    await app.flush();
    const frame = app.text();
    assert.match(frame, /你好世界/);
    assert.match(frame, /😀/);
  } finally {
    await app.dispose();
  }
});

test("resize updates captured frame size", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    app.mount(() =>
      h("text", null, getValue(app.width) ? `w=${getValue(app.width)}` : "x"),
    );
    await app.flush();
    await app.resize(24, 5);
    const frame = app.text();
    const lines = frame.split("\n").filter((l) => l.trim().length > 0);
    assert.ok(lines.length <= 5);
  } finally {
    await app.dispose();
  }
});

test("unmount/dispose releases resources without throwing", async () => {
  const app = await createTestApp({ width: 30, height: 8 });
  const count = reactive(0);
  app.mount(() => h("box", null, h("text", null, "n=", app.bind(count))));
  await app.flush();
  assert.match(app.text(), /n=0/);
  app.unmount();
  await app.flush();
  assert.doesNotMatch(app.text(), /n=0/);
  count(9);
  await app.flush();
  await app.dispose();
});

test("a stale unmount callback does not detach the current cleanup", async () => {
  const app = await createTestApp({ width: 30, height: 8 });
  try {
    const unmountFirst = app.mount(() => h("text", null, "first"));
    app.unmount();
    app.mount(() => h("text", null, "second"));
    unmountFirst();
    await app.flush();
    assert.match(app.text(), /second/);
    app.unmount();
    await app.flush();
    assert.doesNotMatch(app.text(), /second/);
  } finally {
    await app.dispose();
  }
});

test("button activates on Enter when focused", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    let presses = 0;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(
          Button,
          {
            id: "inc",
            onPress: () => {
              presses++;
            },
          },
          "Increment",
        ),
      ),
    );
    await app.flush();
    await app.pressTab();
    assert.equal(app.focus.current(), "inc");
    await app.pressEnter();
    assert.equal(presses, 1);
  } finally {
    await app.dispose();
  }
});

test("bound text skips redraws when only stripped controls change", async () => {
  const app = await createTestApp({ width: 20, height: 4 });
  try {
    const label = reactive("ready");
    app.mount(() => h("text", null, app.bind(label)));
    await app.flush();
    assert.ok(app.backend instanceof OpenTUIBackend);
    const line = app.backend.getRenderable(app.root.children[0]!);
    assert.ok(line);
    let changes = 0;
    line.on("line-info-change", () => changes++);

    label("re\x07ady\u009f");
    await app.flush();
    assert.equal(changes, 0);
    label("\x1b[32mdone\x1b[0m");
    await app.flush();
    assert.match(app.text(), /done/);
    assert.ok(changes > 0);
  } finally {
    await app.dispose();
  }
});

test("multiple synchronous updates batch to the final frame and keep node identity", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const count = reactive(0);
    const seen = new Set<unknown>();
    app.mount(() =>
      h(
        "box",
        {
          ref: (n: TerminalElement | null) => {
            if (n) seen.add(n);
          },
          flexDirection: "column",
          padding: 1,
        },
        h("text", null, "n=", app.bind(count)),
      ),
    );
    await app.flush();
    count(1);
    count(2);
    count(3);
    await app.flush();
    assert.match(app.text(), /n=3/);
    assert.equal(seen.size, 1);
  } finally {
    await app.dispose();
  }
});

// NOTE: A failed-branch test (block build returning a node from an earlier
// build) verifies manually that Hydro preserves the previous branch, but
// Hydro also surfaces the collect error as asynchronous uncaught activity
// that fails the whole test file, so it is not asserted here.
test("idle app schedules no motion frames after animations complete", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    let frames = 0;
    app.mount(() => h("text", null, "still"));
    await app.flush();
    const anim = app.motion.animate(
      { v: 0 },
      { v: 1 },
      {
        duration: 100,
        easing: "linear",
        onUpdate: () => {
          frames++;
        },
      },
    );
    await app.advance(150);
    await anim.finished;
    assert.equal(app.motion.activeCount, 0);
    assert.equal(app.motion.isRunning, false);
    const framesAtIdle = frames;
    await app.advance(200);
    assert.equal(frames, framesAtIdle);
  } finally {
    await app.dispose();
  }
});

test("double mount and use after dispose throw", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  app.mount(() => h("text", null, "one"));
  await app.flush();
  assert.throws(
    () => app.mount(() => h("text", null, "two")),
    /already has a mounted root/,
  );
  await app.dispose();
  assert.throws(() => app.mount(() => h("text", null, "three")), /destroyed/);
});
