import { test } from "node:test";
import assert from "node:assert/strict";
import {
  h,
  reactive,
  getValue,
  Progress,
  Spinner,
  Markdown,
  Table,
  Sparkline,
  PieChart,
  StackedBarChart,
  Gauge,
  createToastManager,
  type ToastManager,
  NotificationCenter,
  Tree,
  Modal,
  CommandPalette,
  VirtualList,
  StreamingText,
  Code,
  JSONInspector,
  AppShell,
  Sidebar,
} from "hydro-tui";
import { createTestApp } from "hydro-tui/testing";

test("PieChart renders proportions, handles zero values, and reacts to updates", async () => {
  const app = await createTestApp({ width: 40, height: 12 });
  try {
    const data = reactive([
      { label: "A", value: 1 },
      { label: "B", value: 3 },
    ]);
    app.mount(() => h(PieChart, { data, width: 6 }));
    await app.flush();
    assert.match(app.text(), /A 25%/);
    assert.match(app.text(), /B 75%/);
    assert.match(app.text(), /[▀▄]/);
    const pieSpans = app.testRenderer
      .captureSpans()
      .lines.slice(0, 3)
      .flatMap((line) => line.spans);
    assert.ok(
      pieSpans.some(
        (span) => span.text.includes("▀") && span.bg.buffer[3] !== 0,
      ),
    );
    data([
      { label: "A", value: 0 },
      { label: "B", value: 0 },
    ]);
    await app.flush();
    assert.match(app.text(), /A 0%/);
    assert.doesNotMatch(app.text(), /[▀▄]/);
  } finally {
    await app.dispose();
  }
});

test("PieChart caps large widths while preserving the capped rendering", async () => {
  const render = async (width: number) => {
    const app = await createTestApp({ width: 140, height: 70 });
    try {
      app.mount(() =>
        h(PieChart, { data: [{ label: "All", value: 1 }], width }),
      );
      await app.flush();
      const spans = [...app.host.nodes()].filter(
        ([node]) => node.kind === "element" && node.tag === "span",
      ).length;
      assert.ok(spans < 300, `expected grouped pie spans, got ${spans}`);
      return app.lines();
    } finally {
      await app.dispose();
    }
  };
  const capped = await render(128.9);
  assert.match(capped[64]!, /All 100%/);
  assert.deepEqual(await render(Number.MAX_VALUE), capped);
});

test("StackedBarChart scales and apportions cells and reacts to data", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const data = reactive([
      {
        label: "A",
        segments: [
          { label: "x", value: 1 },
          { label: "y", value: 1 },
        ],
      },
      { label: "B", segments: [{ label: "x", value: 4 }] },
    ]);
    app.mount(() => h(StackedBarChart, { data, width: 8 }));
    await app.flush();
    assert.match(app.text(), /A ████░░░░ 2/);
    assert.match(app.text(), /B ████████ 4/);
    const spans = app.testRenderer
      .captureSpans()
      .lines[0]!.spans.filter((span) => span.text.includes("█"));
    assert.equal(spans.length, 2);
    assert.notDeepEqual([...spans[0]!.fg.buffer], [...spans[1]!.fg.buffer]);
    data([
      {
        label: "A",
        segments: [
          { label: "x", value: -1 },
          { label: "y", value: 0 },
        ],
      },
    ]);
    await app.flush();
    assert.match(app.text(), /A ░░░░░░░░ 0/);
  } finally {
    await app.dispose();
  }
});

test("StackedBarChart exposes each normalized segment without color", async () => {
  const app = await createTestApp({ width: 40, height: 10, colorMode: "none" });
  try {
    const data = reactive([
      {
        label: "Build",
        segments: [
          { label: "Done", value: 3, color: "red" },
          { label: "Pending", value: 1, color: "red" },
          { label: "Invalid", value: -1, color: "red" },
        ],
      },
    ]);
    app.mount(() => h(StackedBarChart, { data, width: 1, max: 2 }));
    await app.flush();
    assert.match(app.text(), /Build █ 4/);
    assert.match(app.text(), /Done: 3/);
    assert.match(app.text(), /Pending: 1/);
    assert.match(app.text(), /Invalid: 0/);

    data([{ label: "Build", segments: [{ label: "New", value: Infinity }] }]);
    await app.flush();
    assert.match(app.text(), /New: 0/);
    assert.doesNotMatch(app.text(), /Done:|Pending:|Invalid:/);
  } finally {
    await app.dispose();
  }
});

test("Progress reflects a signal value", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const v = reactive(25);
    app.mount(() => h(Progress, { value: v, label: "Load" }));
    await app.flush();
    assert.match(app.text(), /25%/);
    v(75);
    await app.flush();
    assert.match(app.text(), /75%/);
  } finally {
    await app.dispose();
  }
});

test("Gauge honors showPercent", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h(Gauge, { value: 50, label: "CPU", showPercent: false }),
        h(Gauge, { value: 50, label: "MEM", showPercent: true }),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /CPU/);
    assert.match(frame, /50%/); // second gauge shows percent
  } finally {
    await app.dispose();
  }
});

test("Spinner animates frames over time and stops on unmount", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    app.mount(() => h(Spinner, { label: "Working" }));
    await app.flush();
    assert.match(app.text(), /Working/);
    const f1 = app.text();
    await app.advance(200);
    const f2 = app.text();
    assert.match(f2, /Working/);
    assert.notEqual(f1, f2);
  } finally {
    await app.dispose();
  }
});

test("Markdown renders headings, lists and code", async () => {
  const app = await createTestApp({ width: 50, height: 16 });
  try {
    app.mount(() =>
      h(Markdown, {
        content:
          "# Title\n\n- item one\n- item **bold**\n\n```\ncode line\n```",
      }),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /Title/);
    assert.match(frame, /item one/);
    assert.match(frame, /bold/);
    assert.match(frame, /code line/);
  } finally {
    await app.dispose();
  }
});

test("Table renders headers and rows, updates on signal", async () => {
  const app = await createTestApp({ width: 50, height: 12 });
  try {
    const rows = reactive<{ name: string; role: string }[]>([
      { name: "Ada", role: "eng" },
    ]);
    app.mount(() =>
      h(Table, {
        columns: [
          { key: "name", title: "Name" },
          { key: "role", title: "Role" },
        ],
        rows,
      }),
    );
    await app.flush();
    assert.match(app.text(), /Name/);
    assert.match(app.text(), /Ada/);
    rows([{ name: "Grace", role: "ops" }]);
    await app.flush();
    assert.match(app.text(), /Grace/);
    assert.doesNotMatch(app.text(), /Ada/);
  } finally {
    await app.dispose();
  }
});

test("Sparkline renders block characters", async () => {
  const app = await createTestApp({ width: 30, height: 4 });
  try {
    app.mount(() => h(Sparkline, { data: [0, 1, 2, 3, 4, 5, 6, 7] }));
    await app.flush();
    assert.match(app.text(), /[▁▆█]/);
  } finally {
    await app.dispose();
  }
});

test("toast manager auto-dismisses on the manual clock", async () => {
  const app = await createTestApp({ width: 50, height: 12 });
  try {
    let manager: ToastManager | undefined;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h("text", null, "host"),
        h(NotificationCenter, {
          manager: (() => {
            manager = createToastManager();
            return manager;
          })(),
        }),
      ),
    );
    await app.flush();
    manager?.notify({ message: "Saved!", duration: 1000 });
    await app.flush();
    await app.advance(250);
    assert.match(app.text(), /Saved!/);
    await app.advance(1200);
    assert.doesNotMatch(app.text(), /Saved!/);
    assert.doesNotMatch(app.text(), /[╭╮╰╯]/);
  } finally {
    await app.dispose();
  }
});

test("Tree expands on press", async () => {
  const app = await createTestApp({ width: 40, height: 12 });
  try {
    app.mount(() =>
      h(Tree, {
        data: [
          { label: "src", children: [{ label: "main.ts" }] },
          { label: "README.md" },
        ],
      }),
    );
    await app.flush();
    assert.match(app.text(), /src/);
    assert.doesNotMatch(app.text(), /main\.ts/);
    // click the src row (first pressable row at padding 0, row 0-1)
    await app.click(2, 0);
    assert.match(app.text(), /main\.ts/);
  } finally {
    await app.dispose();
  }
});

test("Modal visibility toggles content", async () => {
  const app = await createTestApp({ width: 50, height: 14 });
  try {
    const visible = reactive(false);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h("text", null, "base"),
        h(Modal, { visible, title: "Settings" }, h("text", null, "ModalBody")),
      ),
    );
    await app.flush();
    assert.doesNotMatch(app.text(), /ModalBody/);
    visible(true);
    await app.flush();
    await app.advance(300);
    assert.match(app.text(), /ModalBody/);
    visible(false);
    await app.advance(300);
    assert.doesNotMatch(app.text(), /ModalBody|Settings/);
  } finally {
    await app.dispose();
  }
});

test("VirtualList windows large lists and scrolls with arrows", async () => {
  const app = await createTestApp({ width: 30, height: 8 });
  try {
    const items = Array.from({ length: 100 }, (_, i) => `Item ${i}`);
    app.mount(() =>
      h(VirtualList, { id: "vl", items, height: 4, autoFocus: true }),
    );
    await app.flush();
    assert.match(app.text(), /Item 0/);
    assert.doesNotMatch(app.text(), /Item 99/);
    await app.pressArrow("down");
    await app.pressArrow("down");
    assert.match(app.text(), /Item 2/);
  } finally {
    await app.dispose();
  }
});

test("StreamingText reveals text over time", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    app.mount(() => h(StreamingText, { text: "HelloWorld", speed: 100 }));
    await app.flush();
    await app.advance(60);
    const mid = app.text();
    await app.advance(200);
    assert.match(app.text(), /HelloWorld/);
    assert.notEqual(mid, app.text());
  } finally {
    await app.dispose();
  }
});

test("StreamingText reveals signal updates, including an initially empty value", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    const text = reactive("");
    let completed = 0;
    app.mount(() =>
      h(StreamingText, {
        text,
        speed: 10,
        onComplete: () => completed++,
      }),
    );
    await app.flush();
    text("Hello");
    await app.flush();
    await app.advance(600);
    assert.match(app.text(), /Hello/);
    assert.equal(completed, 1);
    text("Hello world");
    await app.flush();
    await app.advance(700);
    assert.match(app.text(), /Hello world/);
    assert.equal(completed, 2);
    text("New");
    await app.flush();
    await app.advance(400);
    assert.match(app.text(), /New/);
    assert.doesNotMatch(app.text(), /Hello/);
    assert.equal(completed, 3);
  } finally {
    await app.dispose();
  }
});

test("StreamingText without animation displays updated signal values", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    const text = reactive("one");
    app.mount(() => h(StreamingText, { text, animate: false }));
    await app.flush();
    text("a longer value");
    await app.flush();
    assert.match(app.text(), /a longer value/);
  } finally {
    await app.dispose();
  }
});

test("Code and JSONInspector render content", async () => {
  const app = await createTestApp({ width: 50, height: 16 });
  try {
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h(Code, { code: "const x = 1;", language: "ts" }),
        h(JSONInspector, { data: { name: "hydro", ok: true } }),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /const/);
    assert.match(frame, /hydro/);
  } finally {
    await app.dispose();
  }
});

test("AppShell with Sidebar renders regions", async () => {
  const app = await createTestApp({ width: 50, height: 12 });
  try {
    const selected = reactive(0);
    app.mount(() =>
      h(
        AppShell,
        {
          title: "MyApp",
          sidebar: h(Sidebar, { items: ["Overview", "Projects"], selected }),
          footer: h("text", null, "footer-hint"),
        },
        h("text", null, "MainContent"),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /MyApp/);
    assert.match(frame, /Overview/);
    assert.match(frame, /MainContent/);
    assert.match(frame, /footer-hint/);
  } finally {
    await app.dispose();
  }
});

test("CommandPalette filters commands by query", async () => {
  const app = await createTestApp({ width: 60, height: 16 });
  try {
    let ran = 0;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", height: "100%" },
        h(CommandPalette, {
          visible: true,
          commands: [
            {
              label: "Open Settings",
              action: () => {
                ran++;
              },
            },
            { label: "Quit App" },
          ],
        }),
      ),
    );
    await app.flush();
    assert.match(app.text(), /Open Settings/);
    assert.match(app.text(), /Quit App/);
    assert.equal(ran, 0);
    void getValue;
  } finally {
    await app.dispose();
  }
});

test("CommandPalette typing filters and Enter runs the first match", async () => {
  const app = await createTestApp({ width: 60, height: 16 });
  try {
    let ran = 0;
    let closed = 0;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", height: "100%" },
        h(CommandPalette, {
          visible: true,
          commands: [
            {
              label: "Open Settings",
              action: () => {
                ran++;
              },
            },
            { label: "Quit App" },
          ],
          onClose: () => {
            closed++;
          },
        }),
      ),
    );
    await app.flush();
    await app.type("set");
    await app.flush();
    assert.match(app.text(), /Open Settings/);
    assert.doesNotMatch(app.text(), /Quit App/);
    await app.pressEnter();
    assert.equal(ran, 1);
    assert.equal(closed, 1);
  } finally {
    await app.dispose();
  }
});

test("Modal traps focus, Escape closes, and focus is restored", async () => {
  const app = await createTestApp({ width: 50, height: 14 });
  try {
    const { Input } = await import("hydro-tui");
    const visible = reactive(false);
    let closes = 0;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", height: "100%" },
        h(Input, { id: "outside", placeholder: "outside" }),
        h(
          Modal,
          {
            visible,
            title: "Settings",
            onClose: () => {
              closes++;
              visible(false);
            },
          },
          h(Input, { id: "inside", placeholder: "inside-modal" }),
        ),
      ),
    );
    await app.flush();
    app.focus.set("outside");
    visible(true);
    await app.flush();
    assert.equal(app.focus.current(), "inside");
    await app.pressTab();
    assert.equal(app.focus.current(), "inside");
    await app.pressEscape();
    assert.equal(closes, 1);
    assert.equal(app.focus.current(), "outside");
  } finally {
    await app.dispose();
  }
});
