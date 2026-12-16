import { test } from "node:test";
import assert from "node:assert/strict";
import { h, reactive, getValue, Input, createApp } from "hydro-tui";
import { createTestApp, createTestRenderer } from "hydro-tui/testing";

test("live app removes its process signal handlers on exit", async () => {
  const renderer = await createTestRenderer({ width: 20, height: 4 });
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  const before = signals.map((signal) => process.listeners(signal));
  const app = await createApp({ renderer: renderer.renderer });
  try {
    const added = signals.map((signal, index) =>
      process
        .listeners(signal)
        .filter((listener) => !before[index]!.includes(listener)),
    );
    for (const listeners of added) assert.equal(listeners.length, 1);
    app.exit();
    await app.readExit();
    for (const [index, signal] of signals.entries())
      assert.equal(
        process.listeners(signal).includes(added[index]![0]!),
        false,
      );
  } finally {
    app.dispose();
    await renderer.dispose();
  }
});

test("a throwing exit listener does not interrupt terminal teardown", async () => {
  const { renderer, dispose } = await createTestRenderer({
    width: 20,
    height: 4,
  });
  const app = await createApp({ renderer });
  try {
    app.mount(() => h("text", null, "bye"));
    app.motion.animate({ value: 0 }, { value: 1 }, { loop: true });
    const error = new Error("exit listener failed");
    app.events.prependListener("exit", () => {
      throw error;
    });

    assert.throws(
      () => app.exit(7),
      (thrown) => thrown === error,
    );
    assert.equal(renderer.isDestroyed, true);
    assert.equal(app.root.children.length, 0);
    assert.equal(app.motion.activeCount, 0);
    assert.equal(await app.readExit(), 7);
    assert.throws(() => app.mount(() => h("text", null, "again")), /destroyed/);
  } finally {
    app.dispose();
    await dispose();
  }
});

test("exit resolves readExit with the code and is idempotent", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    app.mount(() => h("text", null, "bye"));
    await app.flush();
    app.exit(7);
    assert.equal(await app.readExit(), 7);
    assert.equal(app.exiting, true);
    app.exit(9);
    assert.equal(await app.readExit(), 7);
    // Frame capture still works on the headless renderer after exit.
    await app.flush();
    assert.doesNotMatch(app.text(), /bye/);
  } finally {
    await app.dispose();
  }
});

test("dispose after exit and double dispose do not throw", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  app.mount(() => h("text", null, "x"));
  await app.flush();
  app.exit(0);
  await app.dispose();
  await app.dispose();
  await app.dispose();
});

test("Ctrl+C exits with code 130 even when an input is focused", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    app.mount(() => h(Input, { id: "name", placeholder: "name" }));
    await app.flush();
    app.focus.set("name");
    await app.press("ctrl+c");
    assert.equal(app.exiting, true);
    assert.equal(await app.readExit(), 130);
  } finally {
    await app.dispose();
  }
});

test("plain 'q' keymap does not steal the key from text inputs", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const value = reactive("");
    let quits = 0;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Input, { id: "draft", value, onInput: (v: string) => value(v) }),
      ),
    );
    app.keymap({
      q: () => {
        quits++;
      },
    });
    await app.flush();
    app.focus.set("draft");
    await app.type("q");
    assert.equal(getValue(value), "q");
    assert.equal(quits, 0);
    app.focus.clear();
    await app.press("q");
    assert.equal(quits, 1);
  } finally {
    await app.dispose();
  }
});

test("exit during a looping animation does not hang or throw", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    const state = { v: 0 };
    app.mount(() => h("text", null, "anim"));
    await app.flush();
    app.motion.animate(
      state,
      { v: 1 },
      { duration: 100, loop: true, easing: "linear" },
    );
    await app.advance(50);
    app.exit(3);
    assert.equal(await app.readExit(), 3);
    assert.equal(app.motion.activeCount, 0);
    await app.flush();
    await app.advance(200);
  } finally {
    await app.dispose();
  }
});
