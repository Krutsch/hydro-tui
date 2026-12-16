import { test } from "node:test";
import assert from "node:assert/strict";
import {
  h,
  reactive,
  presence,
  fade,
  slide,
  move,
  collapse,
  wipe,
  dissolve,
  typewriter,
  scramble,
  glitch,
  crossfade,
} from "hydro-tui";
import {
  fadeIn,
  slideIn,
  expand as expandNode,
  wipeIn,
  dissolveIn,
  typewriterIn,
  scrambleIn,
  sweepIn,
  glitchIn,
  moveIn,
  crossfadeIn,
} from "hydro-tui/motion";
import { createTestApp, type TestApp } from "hydro-tui/testing";
import type { TerminalElement } from "hydro-tui";
import type { TransitionPlayback } from "hydro-tui/motion";
import type { TransitionEffect } from "hydro-tui/motion";

async function withNode(
  run: (app: TestApp, node: TerminalElement) => Promise<void>,
) {
  const app = await createTestApp({ width: 44, height: 10 });
  try {
    let node: TerminalElement | undefined;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(
          "box",
          {
            ref: (n: TerminalElement | null) => {
              node = n ?? undefined;
            },
            height: 3,
          },
          h("text", null, "PresetTarget"),
        ),
      ),
    );
    await app.flush();
    await run(app, node as TerminalElement);
  } finally {
    await app.dispose();
  }
}

const presetCases: [string, (node: TerminalElement) => TransitionPlayback][] = [
  ["fadeIn", (n) => fadeIn(n, { duration: 80 })],
  ["slideIn", (n) => slideIn(n, { duration: 80 })],
  ["moveIn", (n) => moveIn(n, { duration: 80 })],
  ["expand", (n) => expandNode(n, { duration: 80 })],
  ["wipeIn", (n) => wipeIn(n, { duration: 80 })],
  ["dissolveIn", (n) => dissolveIn(n, { duration: 80 })],
  ["typewriterIn", (n) => typewriterIn(n, { duration: 80 })],
  ["scrambleIn", (n) => scrambleIn(n, { duration: 80 })],
  ["sweepIn", (n) => sweepIn(n, { duration: 80 })],
  ["glitchIn", (n) => glitchIn(n, { duration: 80 })],
  ["crossfadeIn", (n) => crossfadeIn(n, { duration: 80 })],
];

for (const [name, make] of presetCases) {
  test(`${name} plays to completion and restores the target`, async () => {
    await withNode(async (app, node) => {
      const playback = make(node);
      const done = playback.play();
      await app.advance(200);
      await done;
      assert.equal(playback.done, true);
      assert.match(app.text(), /PresetTarget/);
    });
  });
}

test("clearing motion cancels active and deferred transition playback", async () => {
  await withNode(async (app, node) => {
    const active = fadeIn(node, { duration: 100 });
    const delayed = fadeIn(node, { delay: 50 }).reverse();
    const finished = Promise.all([active.play(), delayed.play()]);
    app.motion.clear();
    await finished;
    assert.equal(active.done, false);
    assert.equal(delayed.done, false);
    await app.advance(150);
    assert.match(app.text(), /PresetTarget/);
  });
});

test("a text transition tolerates a reactive replacement of its text nodes", async () => {
  const app = await createTestApp();
  try {
    const showOriginal = reactive(true);
    const ref: { current: TerminalElement | null } = { current: null };
    app.mount(() =>
      h(
        "box",
        { ref },
        app.block(showOriginal, (original) =>
          h("text", null, original ? "Original" : "Replacement"),
        ),
      ),
    );
    await app.flush();
    assert.ok(ref.current);
    const transition = typewriterIn(ref.current, { duration: 100 });
    const finished = transition.play();
    showOriginal(false);
    await app.flush();
    await app.advance(100);
    await finished;
    assert.match(app.text(), /Replacement/);
    assert.doesNotMatch(app.text(), /Original/);
  } finally {
    await app.dispose();
  }
});

test("presence works with every preset effect for enter and exit", async () => {
  const effects: [string, TransitionEffect][] = [
    ["move", move({ duration: 80 })],
    ["collapse", collapse({ duration: 80 })],
    ["wipe", wipe({ duration: 80 })],
    ["dissolve", dissolve({ duration: 80 })],
    ["typewriter", typewriter({ duration: 80 })],
    ["scramble", scramble({ duration: 80 })],
    ["glitch", glitch({ duration: 80 })],
    ["crossfade", crossfade({ duration: 80 })],
  ];
  for (const [name, effect] of effects) {
    const app = await createTestApp({ width: 44, height: 10 });
    try {
      const show = reactive(true);
      app.mount(() =>
        h(
          "box",
          { flexDirection: "column", padding: 1 },
          presence(show, { enter: effect, exit: effect }, () =>
            h("text", null, `Box-${name}`),
          ),
        ),
      );
      await app.flush();
      await app.advance(200);
      assert.match(app.text(), new RegExp(`Box-${name}`), `${name} enter`);
      show(false);
      await app.flush();
      await app.advance(200);
      assert.doesNotMatch(
        app.text(),
        new RegExp(`Box-${name}`),
        `${name} exit`,
      );
    } finally {
      await app.dispose();
    }
  }
});

test("reduced motion presence mounts and unmounts immediately", async () => {
  const app = await createTestApp({
    width: 40,
    height: 8,
    motion: { reducedMotion: true },
  });
  try {
    const show = reactive(true);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        presence(
          show,
          { enter: fade({ duration: 500 }), exit: fade({ duration: 500 }) },
          () => h("text", null, "InstantBox"),
        ),
      ),
    );
    await app.flush();
    assert.match(app.text(), /InstantBox/);
    show(false);
    await app.flush();
    assert.doesNotMatch(app.text(), /InstantBox/);
  } finally {
    await app.dispose();
  }
});

test("presence with a signal-reading getter source reacts to changes", async () => {
  const { getValue } = await import("hydro-tui");
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const flag = reactive(0);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        presence(
          () => getValue(flag) === 0,
          { enter: fade({ duration: 80 }), exit: fade({ duration: 80 }) },
          () => h("text", null, "GetterBox"),
        ),
      ),
    );
    await app.flush();
    await app.advance(150);
    assert.match(app.text(), /GetterBox/);
    flag(1);
    await app.flush();
    await app.advance(200);
    assert.doesNotMatch(app.text(), /GetterBox/);
  } finally {
    await app.dispose();
  }
});

test("cancel during exit delay keeps the subtree mounted", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const show = reactive(true);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        presence(
          show,
          {
            enter: fade({ duration: 60 }),
            exit: slide({ from: "left", duration: 60, delay: 120 }),
          },
          () => h("text", null, "DelayBox"),
        ),
      ),
    );
    await app.flush();
    await app.advance(150);
    assert.match(app.text(), /DelayBox/);
    show(false);
    await app.flush();
    await app.advance(40);
    // Still within the exit delay: content should still be present.
    assert.match(app.text(), /DelayBox/);
    show(true);
    await app.flush();
    await app.advance(300);
    assert.match(app.text(), /DelayBox/);
  } finally {
    await app.dispose();
  }
});
