import { test } from "node:test";
import assert from "node:assert/strict";
import {
  h,
  reactive,
  getValue,
  animate,
  fade,
  presence,
  interpolate,
  parseColor,
  mixColor,
  getEasing,
  stepSpring,
  type TerminalElement,
  spring,
} from "hydro-tui";
import {
  fadeIn,
  MotionEngine,
  quantizeColor,
  stagger,
  timeline,
} from "hydro-tui/motion";
import { createTestApp } from "hydro-tui/testing";

test("explicit animate on a plain object advances with the manual clock", async () => {
  const app = await createTestApp({ width: 30, height: 8 });
  try {
    app.mount(() => h("text", null, "x"));
    await app.flush();
    const state = { x: 0 };
    const anim = animate(
      state,
      { x: 100 },
      { duration: 200, easing: "linear" },
    );
    await app.advance(100);
    assert.equal(state.x, 50);
    await app.advance(100);
    assert.equal(state.x, 100);
    await anim.finished;
    assert.equal(anim.done, true);
  } finally {
    await app.dispose();
  }
});

test("animation can be paused, reversed, finished and cancelled", async () => {
  const app = await createTestApp({ width: 30, height: 8 });
  try {
    app.mount(() => h("text", null, "x"));
    await app.flush();
    const state = { x: 0 };
    const anim = animate(
      state,
      { x: 100 },
      { duration: 200, easing: "linear" },
    );
    await app.advance(50);
    assert.equal(state.x, 25);
    anim.pause();
    await app.advance(50);
    assert.equal(state.x, 25);
    anim.resume();
    await app.advance(50);
    assert.equal(state.x, 50);
    anim.reverse();
    await app.advance(50);
    assert.equal(state.x, 25);
    anim.finish();
    assert.equal(state.x, 0);
    await anim.finished;
    // reverse after done restarts with a fresh finished promise
    anim.reverse();
    await app.advance(100);
    assert.equal(state.x, 50);
    anim.cancel();
    await anim.finished;
  } finally {
    await app.dispose();
  }
});

test("implicit reactive width animation interpolates and completes", async () => {
  const app = await createTestApp({ width: 50, height: 10 });
  try {
    const expanded = reactive(false);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(
          "box",
          {
            width: app.bind(expanded, (v) => (v ? 30 : 10)),
            height: 3,
            border: "rounded",
            animate: { width: { duration: 200, easing: "linear" } },
          },
          h("text", null, "panel"),
        ),
      ),
    );
    await app.flush();
    const w0 = (
      app
        .text()
        .split("\n")
        .find((l) => l.includes("╭")) ?? ""
    ).trimEnd().length;
    expanded(true);
    await app.flush();
    await app.advance(100);
    const wMid = (
      app
        .text()
        .split("\n")
        .find((l) => l.includes("╭")) ?? ""
    ).trimEnd().length;
    await app.advance(150);
    const wEnd = (
      app
        .text()
        .split("\n")
        .find((l) => l.includes("╭")) ?? ""
    ).trimEnd().length;
    assert.ok(wMid > w0, `mid ${wMid} should exceed start ${w0}`);
    assert.ok(wEnd >= wMid, `end ${wEnd} should be >= mid ${wMid}`);
  } finally {
    await app.dispose();
  }
});

test("presence enter/exit transitions mount and unmount", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const show = reactive(true);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h("text", null, "top"),
        presence(
          show,
          { enter: fade({ duration: 100 }), exit: fade({ duration: 100 }) },
          () => h("text", null, "PresenceBox"),
        ),
        h("text", null, "bottom"),
      ),
    );
    await app.flush();
    await app.advance(150);
    assert.match(app.text(), /PresenceBox/);
    show(false);
    await app.flush();
    assert.match(app.text(), /PresenceBox/); // still present during exit
    await app.advance(150);
    assert.doesNotMatch(app.text(), /PresenceBox/);
    assert.match(app.text(), /bottom/);
    show(true);
    await app.flush();
    await app.advance(150);
    assert.match(app.text(), /PresenceBox/);
  } finally {
    await app.dispose();
  }
});

test("presence exit during enter reverses cleanly", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const show = reactive(true);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        presence(
          show,
          { enter: fade({ duration: 200 }), exit: fade({ duration: 200 }) },
          () => h("text", null, "RevBox"),
        ),
      ),
    );
    await app.flush();
    await app.advance(60); // mid-enter
    show(false);
    await app.flush();
    await app.advance(300);
    assert.doesNotMatch(app.text(), /RevBox/);
    show(true);
    await app.flush();
    await app.advance(300);
    assert.match(app.text(), /RevBox/);
  } finally {
    await app.dispose();
  }
});

test("reduced motion applies final values immediately", async () => {
  const app = await createTestApp({
    width: 30,
    height: 8,
    motion: { reducedMotion: true },
  });
  try {
    app.mount(() => h("text", null, "x"));
    await app.flush();
    const state = { x: 0 };
    const anim = animate(state, { x: 42 }, { duration: 500 });
    assert.equal(state.x, 42);
    assert.equal(anim.done, true);
    await anim.finished;
  } finally {
    await app.dispose();
  }
});

test("interpolate, easing, colors and spring helpers", () => {
  assert.equal(interpolate(0, 100, 0.25), 25);
  assert.equal(getEasing("linear")(0.3), 0.3);
  assert.ok(Math.abs(getEasing("easeOutCubic")(1) - 1) < 1e-9);
  assert.ok(parseColor("#ff0000"));
  assert.equal(mixColor("#000000", "#ffffff", 0.5), "#808080");
  const settled = stepSpring({ value: 0, velocity: 0 }, 0, 16, spring.snappy());
  assert.equal(settled.value, 0);
  let s = { value: 0, velocity: 0 };
  for (let i = 0; i < 600; i++) s = stepSpring(s, 10, 16, spring.snappy());
  assert.ok(
    Math.abs(s.value - 10) < 0.05,
    `spring should settle near target, got ${s.value}`,
  );
});

test("duration-based springs end exactly at their target", () => {
  const engine = new MotionEngine();
  const state = { x: 0 };
  const animation = engine.animate(
    state,
    { x: 100 },
    {
      duration: 100,
      spring: spring.bouncy(),
    },
  );
  engine.tick(100);
  assert.equal(state.x, 100);
  assert.equal(animation.done, true);
  const reverse = engine.animate(
    state,
    { x: 200 },
    {
      duration: 100,
      direction: "reverse",
      spring: spring.bouncy(),
    },
  );
  engine.tick(100);
  assert.equal(state.x, 100);
  assert.equal(reverse.done, true);
});

test("animation loops consume elapsed time across iteration boundaries", () => {
  const engine = new MotionEngine();
  const state = { x: 0 };
  const loops: number[] = [];
  const animation = engine.animate(
    state,
    { x: 10 },
    {
      duration: 100,
      easing: "linear",
      loop: 2,
      alternate: true,
      onLoop: (iteration) => loops.push(iteration),
    },
  );
  engine.tick(250);
  assert.equal(state.x, 5);
  assert.deepEqual(loops, [1, 2]);
  assert.equal(animation.done, false);
  engine.tick(50);
  assert.equal(state.x, 10);
  assert.equal(animation.done, true);
  const normal = { x: 0 };
  const repeated = engine.animate(
    normal,
    { x: 10 },
    {
      duration: 100,
      delay: 50,
      easing: "linear",
      loop: 1,
    },
  );
  engine.tick(200);
  assert.equal(normal.x, 5);
  engine.tick(50);
  assert.equal(normal.x, 10);
  assert.equal(repeated.done, true);
});

test("ANSI 256 grayscale quantization returns palette RGB values", () => {
  assert.equal(quantizeColor("#808080", "ansi256"), "#808080");
  assert.equal(quantizeColor("#080808", "ansi256"), "#080808");
  assert.equal(quantizeColor("#eeeeee", "ansi256"), "#eeeeee");
});

test("manual motion advance rejects invalid time steps", () => {
  const engine = new MotionEngine();
  assert.throws(() => engine.advance(1, 0), RangeError);
  assert.throws(() => engine.advance(1, -1), RangeError);
  assert.throws(() => engine.advance(1, 1e-300), RangeError);
  assert.throws(() => engine.advance(Infinity), RangeError);
});

test("advance finishes both kinds of tween on the exact last frame", () => {
  for (const duration of [100, 200, 400, 1000]) {
    const frames: number[] = [];
    const engine = new MotionEngine({ onFrame: (dt) => frames.push(dt) });
    const tween = engine.animate({ x: 0 }, { x: 1 }, { duration });
    const property = engine.animateProperty(0, 1, () => {}, { duration });
    engine.advance(duration);
    assert.equal(tween.done, true, `explicit ${duration}ms`);
    assert.equal(property.done, true, `implicit ${duration}ms`);
    assert.equal(frames.length, (duration * engine.fps) / 1000);
    assert.equal(engine.activeCount, 0);
  }
});

test("fractional frames honor delays and reverse loop boundaries", () => {
  const engine = new MotionEngine({ fps: 24, duration: 10 });
  const state = { x: 1e16 };
  const animation = engine.animate(
    state,
    { x: 1 },
    {
      delay: 200,
      direction: "reverse",
      alternate: true,
      loop: 1,
    },
  );
  const property = engine.animateProperty(0, 1, () => {}, { delay: 200 });
  engine.advance(210);
  assert.equal(property.done, true);
  assert.equal(animation.iteration, 1);
  assert.equal(state.x, 1e16);
  engine.advance(9.99);
  assert.equal(animation.done, false);
  engine.advance(0.01);
  assert.equal(animation.done, true);
  assert.equal(state.x, 1);
});

test("invalid timing never starts or corrupts a running animation", () => {
  const engine = new MotionEngine();
  assert.throws(() => engine.animate({}, {}, { duration: NaN }), RangeError);
  assert.throws(
    () => engine.animateProperty(0, 1, () => {}, { delay: Infinity }),
    RangeError,
  );
  const state = { x: 0 };
  const animation = engine.animate(state, { x: 1 }, { duration: 20 });
  assert.throws(
    () => animation.retarget({ x: 2 }, { duration: NaN }),
    RangeError,
  );
  engine.tick(20);
  assert.equal(state.x, 1);
  assert.equal(engine.activeCount, 0);
});

test("engine duration applies to implicit and explicit tweens unless overridden", () => {
  const engine = new MotionEngine({ duration: 80 });
  const state = { x: 0 };
  let width: unknown;
  const options = { duration: undefined, easing: "linear" } as const;
  engine.animate(state, { x: 10 }, options);
  engine.animateProperty(0, 10, (v) => (width = v), options);
  const shorter = engine.animate({ x: 0 }, { x: 1 }, { duration: 40 });
  engine.tick(40);
  assert.equal(state.x, 5);
  assert.equal(width, 5);
  assert.equal(shorter.done, true);
});

test("implicit shorthand uses the app duration even after a theme change", async () => {
  const app = await createTestApp({ motion: { duration: 20 } });
  try {
    const width = reactive(10);
    let node: TerminalElement | undefined;
    await app.mountAndFlush(() =>
      h("box", {
        width: app.bind(width),
        animate: { width: true },
        ref: (n: TerminalElement | null) => {
          node = n ?? undefined;
        },
      }),
    );
    app.theme.set("light");
    width(30);
    await app.flush();
    await app.advance(20);
    assert.ok(node);
    assert.equal(app.host.readValues(node).width, 30);
    assert.equal(app.motion.activeCount, 0);
  } finally {
    await app.dispose();
  }
});

test("zero duration completes at the delay boundary and reports the final update", () => {
  const engine = new MotionEngine();
  const updates: number[] = [];
  const options = {
    duration: 0,
    delay: 10,
    onUpdate: (p: number) => updates.push(p),
  };
  engine.animate({ x: 0 }, { x: 1 }, options);
  let width: unknown;
  engine.animateProperty(0, 10, (v) => (width = v), options);
  engine.tick(9);
  assert.equal(width, undefined);
  engine.tick(1);
  assert.deepEqual(updates, [1]);
  assert.equal(width, 10);
  assert.equal(engine.activeCount, 0);
});

test("a frame skips removed work and defers new registrations until the next frame", () => {
  const engine = new MotionEngine();
  const calls: string[] = [];
  const other = {
    tick() {
      calls.push("other");
      return false;
    },
  };
  engine.add({
    tick() {
      calls.push("first");
      engine.remove(other);
      engine.add(other);
      return false;
    },
  });
  engine.add(other);
  engine.tick(10);
  assert.deepEqual(calls, ["first"]);
  engine.tick(10);
  assert.deepEqual(calls, ["first", "other"]);
  assert.equal(engine.activeCount, 0);
});

test("stopped frame subscriptions cannot advance a later run", () => {
  const engine = new MotionEngine();
  const frames: ((dt: number) => void)[] = [];
  let stops = 0;
  const source = {
    start: (callback: (dt: number) => void) => frames.push(callback),
    stop: () => stops++,
  };
  engine.setFrameSource(source);
  const tween = engine.animate({ x: 0 }, { x: 1 }, { duration: 100 });
  tween.pause().resume();
  engine.setFrameSource(undefined);
  engine.setFrameSource(source);
  frames[0]!(50);
  frames[1]!(50);
  assert.equal(tween.progress, 0);
  frames[2]!(100);
  assert.equal(tween.done, true);
  assert.equal(stops, 3);
  assert.equal(engine.isRunning, false);
});

test("a failed frame subscription leaves no orphan and can be retried", () => {
  const engine = new MotionEngine();
  let attempts = 0;
  engine.setFrameSource({
    start() {
      if (++attempts === 1) throw new Error("not ready");
    },
    stop() {},
  });
  const state = { x: 0 };
  assert.throws(() => engine.animate(state, { x: 1 }), /not ready/);
  assert.equal(engine.activeCount, 0);
  engine.animate({}, {}, { duration: 10 });
  engine.tick(10);
  assert.equal(attempts, 2);
  assert.equal(state.x, 0);
  assert.equal(engine.isRunning, false);
});

test("reversing from onComplete settles only the original run", async () => {
  const engine = new MotionEngine();
  const state = { x: 0 };
  const animation = engine.animate(
    state,
    { x: 10 },
    {
      duration: 10,
      onComplete() {
        if (state.x === 10) animation.reverse();
      },
    },
  );
  const settled: string[] = [];
  void animation.finished.then(() => settled.push("first"));
  engine.tick(10);
  void animation.finished.then(() => settled.push("second"));
  await Promise.resolve();
  assert.deepEqual(settled, ["first"]);
  assert.equal(engine.activeCount, 1);
  engine.tick(10);
  await Promise.resolve();
  assert.deepEqual(settled, ["first", "second"]);
  assert.equal(state.x, 0);
  assert.equal(engine.activeCount, 0);
});

test("lifecycle callbacks can stop a large frame before it overwrites their changes", () => {
  const engine = new MotionEngine();
  const state = { x: 0 };
  const anim = engine.animate(
    state,
    { x: 10 },
    {
      duration: 10,
      loop: 1,
      onStart: () => anim.pause(),
      onLoop: () => anim.pause(),
    },
  );
  engine.tick(50);
  assert.equal(state.x, 0);
  anim.resume();
  engine.tick(50);
  assert.equal(anim.done, false);
  assert.equal(anim.paused, true);
  anim.resume();
  engine.tick(10);
  assert.equal(anim.done, true);
});

test("retargeting at the endpoint keeps the new animation alive", () => {
  const engine = new MotionEngine({ duration: 10 });
  const state = { x: 0 };
  const anim = engine.animate(
    state,
    { x: 10 },
    {
      onUpdate: () => {
        if (state.x === 10) anim.retarget({ x: 20 });
      },
    },
  );
  let width: unknown;
  const property = engine.animateProperty(
    0,
    10,
    (v) => {
      width = v;
      if (v === 10) property.retarget(20);
    },
    { duration: 10 },
  );
  engine.tick(10);
  assert.equal(engine.activeCount, 2);
  engine.tick(10);
  assert.equal(state.x, 20);
  assert.equal(width, 20);
  assert.equal(engine.activeCount, 0);
});

test("partial retargets continue from the presented values of all properties", () => {
  const engine = new MotionEngine();
  const state = { x: 0, y: 0 };
  const anim = engine.animate(
    state,
    { x: 10, y: 10 },
    { duration: 100, easing: "linear" },
  );
  engine.tick(50);
  anim.retarget({ x: 15 });
  engine.tick(50);
  assert.deepEqual(state, { x: 10, y: 7.5 });
  engine.tick(50);
  assert.deepEqual(state, { x: 15, y: 10 });
});

test("reduced motion also applies synchronously when handles are reused", () => {
  const engine = new MotionEngine({ reducedMotion: true });
  const state = { x: 0 };
  const animation = engine.animate(state, { x: 10 });
  animation.reverse();
  assert.equal(state.x, 0);
  animation.retarget({ x: 20 });
  assert.equal(state.x, 20);
  let width: unknown;
  const property = engine.animateProperty(0, 10, (v) => (width = v));
  property.retarget(20);
  assert.equal(width, 20);
  assert.equal(engine.activeCount, 0);
});

test("clear settles waits and cancels each timer with its original provider", async () => {
  const engine = new MotionEngine();
  const cancelled: string[] = [];
  const callbacks: (() => void)[] = [];
  let elapsed = false;
  for (const name of ["first", "second"]) {
    engine.setTimers({
      setTimeout(callback) {
        callbacks.push(callback);
        return 0;
      },
      clearTimeout: () => cancelled.push(name),
    });
    if (name === "first") void engine.wait(10).then(() => (elapsed = true));
    else engine.defer(() => assert.fail("cleared callback ran"), 10);
  }
  engine.clear();
  await Promise.resolve();
  assert.deepEqual(cancelled, ["first", "second"]);
  assert.equal(elapsed, true);
  for (const callback of callbacks) callback();
});

test("clearing a stagger or timeline does not start pending steps", async () => {
  const app = await createTestApp();
  try {
    app.mount(() => h("text", null, "x"));
    const calls: string[] = [];
    const delayed = stagger(
      [
        () => Promise.resolve(),
        () => {
          calls.push("stagger");
          return Promise.resolve();
        },
      ],
      fade(),
      { delay: 100 },
    );
    const scheduled = timeline()
      .at(100, () => {
        calls.push("timeline");
      })
      .play();
    app.motion.clear();
    await app.flush();
    assert.deepEqual(calls, []);
    await Promise.all([delayed, scheduled]);
  } finally {
    await app.dispose();
  }
});

test("a timeline reports step failures before the remaining steps run", async () => {
  const app = await createTestApp();
  try {
    const error = new Error("timeline step failed");
    let later = false;
    const playback = timeline()
      .at(0, () => Promise.reject(error))
      .at(100, () => {
        later = true;
      })
      .play();
    const rejected = assert.rejects(playback, (thrown) => thrown === error);
    await new Promise<void>((resolve) => setImmediate(resolve));
    await app.advance(100);
    await rejected;
    assert.equal(later, false);
    assert.equal(app.motion.activeCount, 0);
  } finally {
    await app.dispose();
  }
});

test("invalid color alpha is not accepted", () => {
  assert.equal(parseColor("rgba(10, 20, 30, nope)"), undefined);
});

test("stagger and timeline run on the manual clock", async () => {
  const app = await createTestApp({ width: 40, height: 12 });
  try {
    const nodes: TerminalElement[] = [];
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(
          "box",
          {
            ref: (n: TerminalElement | null) => {
              if (n) nodes[0] = n;
            },
            height: 1,
          },
          h("text", null, "one"),
        ),
        h(
          "box",
          {
            ref: (n: TerminalElement | null) => {
              if (n) nodes[1] = n;
            },
            height: 1,
          },
          h("text", null, "two"),
        ),
      ),
    );
    await app.flush();
    const play = stagger(nodes, fade({ duration: 50 }), { delay: 50 });
    await app.advance(300);
    await play;
    assert.match(app.text(), /one/);
    assert.match(app.text(), /two/);

    const obj = { v: 0 };
    const tl = timeline().at(0, () =>
      app.motion.animate(obj, { v: 10 }, { duration: 100, easing: "linear" }),
    );
    const tlPlay = tl.play();
    await app.advance(150);
    await tlPlay;
    assert.equal(obj.v, 10);
  } finally {
    await app.dispose();
  }
});

test("fadeIn playback finishes and restores visual state", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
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
          },
          h("text", null, "FadeMe"),
        ),
      ),
    );
    await app.flush();
    const playback = fadeIn(node as TerminalElement, { duration: 100 });
    const done = playback.play();
    await app.advance(150);
    await done;
    assert.equal(playback.done, true);
    assert.match(app.text(), /FadeMe/);
    void getValue;
  } finally {
    await app.dispose();
  }
});

test("app.animate on an element ref animates rendered position", async () => {
  const app = await createTestApp({ width: 44, height: 8 });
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
            height: 1,
          },
          h("text", null, "MOVER"),
        ),
      ),
    );
    await app.flush();
    const lineOf = () =>
      app
        .text()
        .split("\n")
        .find((l) => l.includes("MOVER")) ?? "";
    assert.equal(lineOf().indexOf("MOVER"), 1);
    const anim = app.animate(
      node as TerminalElement,
      { translateX: 10 },
      { duration: 200, easing: "linear" },
    );
    await app.advance(100);
    const mid = lineOf().indexOf("MOVER");
    assert.ok(
      mid > 1 && mid < 11,
      `expected intermediate position, got column ${mid}`,
    );
    await app.advance(150);
    assert.equal(lineOf().indexOf("MOVER"), 11);
    await anim.finished;
    assert.equal(anim.done, true);
  } finally {
    await app.dispose();
  }
});

test("implicit animation retargets mid-flight without jumping", async () => {
  const app = await createTestApp({ width: 50, height: 10 });
  try {
    const expanded = reactive(false);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(
          "box",
          {
            width: app.bind(expanded, (v) => (v ? 30 : 10)),
            height: 3,
            border: "rounded",
            animate: { width: { duration: 200, easing: "linear" } },
          },
          h("text", null, "panel"),
        ),
      ),
    );
    await app.flush();
    const widthOf = () =>
      (
        app
          .text()
          .split("\n")
          .find((l) => l.includes("╭")) ?? ""
      ).trimEnd().length;
    expanded(true);
    await app.flush();
    await app.advance(100);
    const mid = widthOf();
    expanded(false);
    await app.flush();
    await app.advance(100);
    const returning = widthOf();
    assert.ok(
      mid > 12 && mid < 30,
      `mid width ${mid} should be between endpoints`,
    );
    assert.ok(
      returning < mid,
      `retargeted width ${returning} should head back from ${mid}`,
    );
    await app.advance(200);
    assert.equal(widthOf(), 11);
  } finally {
    await app.dispose();
  }
});

test("removing an animated property cancels its pending update", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    const width = reactive<number | undefined>(10);
    let node: TerminalElement | undefined;
    app.mount(() =>
      h("box", {
        width: app.bind(width),
        height: 1,
        animate: { width: { duration: 200, easing: "linear" } },
        ref: (value: TerminalElement | null) => {
          node = value ?? undefined;
        },
      }),
    );
    await app.flush();
    assert.ok(node);
    width(30);
    await app.flush();
    await app.advance(50);
    width(undefined);
    await app.flush();
    await app.advance(300);
    assert.equal(app.host.readValues(node).width, undefined);
  } finally {
    await app.dispose();
  }
});

test("animation loop, alternate, delay and fill modes", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    app.mount(() => h("text", null, "x"));
    await app.flush();
    const state = { v: 0 };
    let loops = 0;
    animate(
      state,
      { v: 10 },
      {
        duration: 100,
        easing: "linear",
        loop: 2,
        alternate: true,
        onLoop: () => {
          loops++;
        },
      },
    );
    await app.advance(100);
    assert.equal(state.v, 10);
    assert.equal(loops, 1);
    await app.advance(100);
    assert.equal(state.v, 0);
    assert.equal(loops, 2);
    await app.advance(100);
    assert.equal(state.v, 10);

    const delayed = { v: 5 };
    animate(
      delayed,
      { v: 15 },
      { duration: 100, delay: 100, easing: "linear", fill: "backwards" },
    );
    await app.advance(50);
    assert.equal(delayed.v, 5);
    await app.advance(150);
    assert.equal(delayed.v, 15);
  } finally {
    await app.dispose();
  }
});

test("sequence and parallel compose animations in order", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    app.mount(() => h("text", null, "x"));
    await app.flush();
    const order: string[] = [];
    const mk = (label: string) => {
      const s = { v: 0 };
      return animate(
        s,
        { v: 1 },
        {
          duration: 100,
          easing: "linear",
          onComplete: () => {
            order.push(label);
          },
        },
      );
    };
    const seq = (async () => {
      await mk("a").finished;
      await mk("b").finished;
    })();
    // Each animation starts only after the previous one finishes, so
    // advance in steps (with flushes) rather than one large jump.
    await app.advance(120);
    await app.advance(120);
    await app.advance(120);
    await seq;
    assert.deepEqual(order, ["a", "b"]);

    const p1 = { v: 0 };
    const p2 = { v: 0 };
    const both = Promise.all([
      animate(p1, { v: 5 }, { duration: 100, easing: "linear" }).finished,
      animate(p2, { v: 7 }, { duration: 100, easing: "linear" }).finished,
    ]);
    await app.advance(150);
    await both;
    assert.equal(p1.v, 5);
    assert.equal(p2.v, 7);
  } finally {
    await app.dispose();
  }
});
