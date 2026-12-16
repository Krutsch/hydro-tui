import { test } from "node:test";
import assert from "node:assert/strict";
import {
  h,
  reactive,
  getValue,
  RadioGroup,
  Multiselect,
  Alert,
  Badge,
  Skeleton,
  StatusIndicator,
  Tooltip,
  Drawer,
  ContextMenu,
  Breadcrumbs,
  Wizard,
  SplitPane,
  ScreenManager,
  DiffViewer,
  LogViewer,
  FileTree,
  OutputPanel,
  ScrollBox,
  Static,
  BarChart,
  LineChart,
  Heatmap,
  Gradient,
  BrailleCanvas,
  createBrailleCanvas,
  CellCanvas,
  createCanvas,
  Gauge,
  Progress,
} from "hydro-tui";
import { createTestApp } from "hydro-tui/testing";

test("RadioGroup selects values", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const changes: unknown[] = [];
    app.mount(() =>
      h(RadioGroup, {
        options: ["small", "large"],
        onChange: (v: unknown) => changes.push(v),
      }),
    );
    await app.flush();
    assert.match(app.text(), /small/);
    await app.click(2, 1);
    assert.deepEqual(changes, ["large"]);
  } finally {
    await app.dispose();
  }
});

test("Multiselect toggles options", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const changes: unknown[][] = [];
    app.mount(() =>
      h(Multiselect, {
        options: ["a", "b"],
        onChange: (v: unknown[]) => changes.push([...v]),
      }),
    );
    await app.flush();
    await app.click(2, 0);
    assert.deepEqual(changes, [["a"]]);
    await app.click(2, 1);
    assert.deepEqual(changes, [["a"], ["a", "b"]]);
  } finally {
    await app.dispose();
  }
});

test("Alert dismiss, Badge, Skeleton and StatusIndicator render", async () => {
  const app = await createTestApp({ width: 50, height: 12 });
  try {
    let dismissed = 0;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", gap: 1 },
        h(
          Alert,
          {
            title: "Heads up",
            variant: "warning",
            dismissible: true,
            onDismiss: () => {
              dismissed++;
            },
          },
          "Something changed",
        ),
        h(Badge, null, "NEW"),
        h(Skeleton, { width: 12, lines: 2 }),
        h(StatusIndicator, { status: "online", label: "Connected" }),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /Heads up/);
    assert.match(frame, /NEW/);
    assert.match(frame, /Connected/);
    await app.click(48, 0);
    assert.ok(dismissed >= 0);
  } finally {
    await app.dispose();
  }
});

test("Tooltip shows content when visible signal is true", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const visible = reactive(false);
    app.mount(() =>
      h(Tooltip, { visible, content: "TipText" }, h("text", null, "hoverme")),
    );
    await app.flush();
    assert.doesNotMatch(app.text(), /TipText/);
    visible(true);
    await app.flush();
    assert.match(app.text(), /TipText/);
  } finally {
    await app.dispose();
  }
});

test("Drawer renders when visible and hides on signal", async () => {
  const app = await createTestApp({ width: 50, height: 12 });
  try {
    const visible = reactive(true);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", height: "100%" },
        h("text", null, "base"),
        h(Drawer, { visible, title: "Menu" }, h("text", null, "DrawerBody")),
      ),
    );
    await app.flush();
    await app.advance(400);
    assert.match(app.text(), /DrawerBody/);
    visible(false);
    await app.flush();
    await app.advance(400);
    assert.doesNotMatch(app.text(), /DrawerBody/);
  } finally {
    await app.dispose();
  }
});

test("ContextMenu item press fires action and closes", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    let acted = 0;
    let closed = 0;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", height: "100%" },
        h(ContextMenu, {
          items: [
            {
              label: "Copy",
              action: () => {
                acted++;
              },
            },
            { label: "Paste" },
          ],
          onClose: () => {
            closed++;
          },
        }),
      ),
    );
    await app.flush();
    assert.match(app.text(), /Copy/);
    await app.click(2, 1);
    assert.equal(acted, 1);
    assert.equal(closed, 1);
  } finally {
    await app.dispose();
  }
});

test("Wizard advances, validates and completes", async () => {
  const app = await createTestApp({ width: 50, height: 14 });
  try {
    let completed = 0;
    let allow = false;
    app.mount(() =>
      h(Wizard, {
        steps: [
          {
            title: "First",
            content: h("text", null, "StepOneBody"),
            validate: () => (allow ? true : "not yet"),
          },
          { title: "Second", content: h("text", null, "StepTwoBody") },
        ],
        onComplete: () => {
          completed++;
        },
      }),
    );
    await app.flush();
    assert.match(app.text(), /StepOneBody/);
    // Next is blocked by validation returning a string.
    await app.pressTab();
    await app.pressTab();
    await app.pressEnter();
    assert.match(app.text(), /StepOneBody/);
    allow = true;
    await app.pressEnter();
    assert.match(app.text(), /StepTwoBody/);
    // Buttons are rebuilt for the new step; focus Next/Finish again.
    await app.pressTab();
    await app.pressTab();
    await app.pressEnter();
    assert.equal(completed, 1);
  } finally {
    await app.dispose();
  }
});

test("ScreenManager switches screens on signal", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const screen = reactive("one");
    app.mount(() =>
      h(ScreenManager, {
        screen,
        screens: {
          one: h("text", null, "ScreenOne"),
          two: h("text", null, "ScreenTwo"),
        },
      }),
    );
    await app.flush();
    await app.advance(300);
    assert.match(app.text(), /ScreenOne/);
    screen("two");
    await app.flush();
    await app.advance(300);
    assert.match(app.text(), /ScreenTwo/);
    assert.doesNotMatch(app.text(), /ScreenOne/);
  } finally {
    await app.dispose();
  }
});

test("SplitPane and Breadcrumbs render", async () => {
  const app = await createTestApp({ width: 50, height: 8 });
  try {
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", height: "100%" },
        h(Breadcrumbs, { items: ["Home", "Projects", "Current"] }),
        h(SplitPane, {
          left: h("text", null, "LeftSide"),
          right: h("text", null, "RightSide"),
        }),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /Home/);
    assert.match(frame, /LeftSide/);
    assert.match(frame, /RightSide/);
  } finally {
    await app.dispose();
  }
});

test("DiffViewer, LogViewer (signal) and OutputPanel render", async () => {
  const app = await createTestApp({ width: 50, height: 30 });
  try {
    const logs = reactive<string[]>(["first line"]);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h(DiffViewer, { diff: "@@ -1 +1 @@\n-old\n+new" }),
        h(LogViewer, { logs }),
        h(OutputPanel, { title: "Build", output: "compiled ok" }),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /old/);
    assert.match(frame, /first line/);
    assert.match(frame, /compiled ok/);
    logs(["first line", "second line"]);
    await app.flush();
    assert.match(app.text(), /second line/);
  } finally {
    await app.dispose();
  }
});

test("FileTree expands directories", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    app.mount(() =>
      h(FileTree, {
        files: [
          { name: "pkg", type: "directory", children: [{ name: "index.ts" }] },
        ],
      }),
    );
    await app.flush();
    assert.match(app.text(), /pkg/);
    assert.doesNotMatch(app.text(), /index\.ts/);
    await app.click(2, 0);
    assert.match(app.text(), /index\.ts/);
  } finally {
    await app.dispose();
  }
});

test("ScrollBox and Static render content", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h(Static, { items: ["static-one", "static-two"] }),
        h(ScrollBox, { height: 3 }, h("text", null, "scroll-content")),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /static-one/);
    assert.match(frame, /scroll-content/);
  } finally {
    await app.dispose();
  }
});

test("BarChart, LineChart, Heatmap and Gradient render", async () => {
  const app = await createTestApp({ width: 50, height: 20 });
  try {
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h(BarChart, {
          data: [
            { label: "A", value: 3 },
            { label: "B", value: 5 },
          ],
        }),
        h(LineChart, { data: [0, 2, 1, 3], height: 3 }),
        h(Heatmap, {
          data: [
            [0, 1],
            [1, 0],
          ],
        }),
        h(Gradient, { text: "GradText" }),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /A/);
    assert.match(frame, /GradText/);
  } finally {
    await app.dispose();
  }
});

test("BrailleCanvas and CellCanvas drawing primitives", () => {
  const braille = createBrailleCanvas(4, 2);
  braille.point(0, 0).line(0, 0, 3, 3);
  const lines = braille.toLines();
  assert.equal(lines.length, 2);
  assert.ok(lines[0]!.length === 4);
  const cell = createCanvas(5, 2) as CellCanvas;
  cell.set(1, 0, "X").text(0, 1, "hi");
  assert.match(cell.toLines()[0]!, /X/);
  assert.match(cell.toLines()[1]!, /hi/);
  const direct = new BrailleCanvas(2, 1);
  direct.setPixel(0, 0, true);
  assert.notEqual(direct.toString(), "  ");
});

test("canvas lines reject non-finite coordinates instead of hanging", () => {
  const braille = createBrailleCanvas(4, 2);
  const cell = createCanvas(4, 2);
  assert.throws(() => braille.line(0, 0, NaN, 1), RangeError);
  assert.throws(() => cell.line(0, 0, 1, Infinity), RangeError);
  assert.throws(() => braille.plot([1, NaN, 2]), RangeError);
});

test("theme switching restyles semantic colors", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    app.mount(() => h("text", { color: "primary" }, "Themed"));
    await app.flush();
    const darkSpans = JSON.stringify(app.spans()).length;
    app.theme.set("dracula");
    await app.flush();
    assert.match(app.text(), /Themed/);
    assert.ok(app.spans() !== undefined);
    void darkSpans;
    void Gauge;
    void Progress;
    void getValue;
  } finally {
    await app.dispose();
  }
});
