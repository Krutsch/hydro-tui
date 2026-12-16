import { test } from "node:test";
import assert from "node:assert/strict";
import {
  h,
  reactive,
  Text,
  LogViewer,
  Input,
  Textarea,
  Password,
  Button,
  Select,
  Spinner,
  Table,
  Tooltip,
  ContextMenu,
  Modal,
  CopyButton,
  ThemeToggle,
  Accordion,
  Carousel,
  ProgressRing,
  themes,
  contrastRatio,
} from "hydro-tui";
import { createTestApp } from "hydro-tui/testing";

test("F7: terminal escape sequences are stripped from rendered text", async () => {
  const app = await createTestApp({ width: 60, height: 8 });
  try {
    const evil =
      "pre \x1b[31mRED\x1b[0m mid \x1b]8;;https://evil.example\x07LINK\x1b]8;;\x07 post";
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Text, null, evil),
        h(LogViewer, { logs: [evil] }),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.equal(frame.includes("\x1b"), false);
    assert.equal(frame.includes("[31m"), false);
    assert.equal(frame.includes("evil.example"), false);
    assert.match(frame, /RED/);
    assert.match(frame, /LINK/);
  } finally {
    await app.dispose();
  }
});

test("F4: built-in themes meet WCAG contrast for text, muted and primary", () => {
  for (const theme of Object.values(themes)) {
    const { background, surface, text, muted, primary } =
      theme.colors as Record<string, string>;
    const pairs: [string, string, string][] = [
      ["text/background", text!, background!],
      ["text/surface", text!, surface!],
      ["muted/background", muted!, background!],
      ["muted/surface", muted!, surface!],
      ["primary/background", primary!, background!],
      ["primary/surface", primary!, surface!],
    ];
    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg);
      assert.ok(
        ratio !== undefined,
        `${theme.name} ${label}: unparseable ${fg} on ${bg}`,
      );
      assert.ok(
        ratio >= 4.5,
        `${theme.name} ${label}: contrast ${ratio.toFixed(2)} < 4.5 (${fg} on ${bg})`,
      );
    }
  }
});

test("F4: COLORFGBG light background selects the light theme by default", async () => {
  const prev = process.env.COLORFGBG;
  const prevTheme = process.env.HYDRO_TUI_THEME;
  process.env.COLORFGBG = "0;15";
  delete process.env.HYDRO_TUI_THEME;
  try {
    const app = await createTestApp({ width: 30, height: 6 });
    try {
      assert.equal(app.theme.get().name, "light");
    } finally {
      await app.dispose();
    }
  } finally {
    if (prev === undefined) delete process.env.COLORFGBG;
    else process.env.COLORFGBG = prev;
    if (prevTheme === undefined) delete process.env.HYDRO_TUI_THEME;
    else process.env.HYDRO_TUI_THEME = prevTheme;
  }
});

test("F2: arrow keys move focus spatially; consuming widgets keep focus", async () => {
  const app = await createTestApp({ width: 40, height: 12 });
  try {
    const changes: number[] = [];
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1, gap: 1 },
        h(Button, { id: "top-btn" }, "Top"),
        h(Button, { id: "bottom-btn" }, "Bottom"),
        h(Select, {
          id: "sel",
          options: ["Alpha", "Beta"],
          onChange: (_o: unknown, i: number) => changes.push(i),
        }),
      ),
    );
    await app.flush();
    app.focus.set("top-btn");
    await app.pressArrow("down");
    assert.equal(app.focus.current(), "bottom-btn");
    await app.pressArrow("down");
    assert.equal(app.focus.current(), "sel");
    // Select consumes ArrowDown/ArrowUp for its own selection; focus stays.
    await app.pressArrow("down");
    assert.equal(app.focus.current(), "sel");
    assert.deepEqual(changes, [1]);
    await app.pressArrow("up");
    assert.equal(app.focus.current(), "sel");
    assert.deepEqual(changes, [1, 0]);
    // Spatial navigation from a plain button works in both directions.
    app.focus.set("bottom-btn");
    await app.pressArrow("up");
    assert.equal(app.focus.current(), "top-btn");
  } finally {
    await app.dispose();
  }
});

test("F3: Spinner respects signal active and reduced motion", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    const active = reactive(false);
    app.mount(() => h(Spinner, { label: "Working", active }));
    await app.flush();
    const still1 = app.text();
    await app.advance(300);
    assert.equal(app.text(), still1);
    active(true);
    await app.flush();
    await app.advance(300);
    const moving = app.text();
    assert.notEqual(moving, still1);
    active(false);
    await app.advance(100);
    const stopped1 = app.text();
    await app.advance(300);
    assert.equal(app.text(), stopped1);
  } finally {
    await app.dispose();
  }

  const calm = await createTestApp({
    width: 40,
    height: 6,
    motion: { reducedMotion: true },
  });
  try {
    calm.mount(() => h(Spinner, { label: "Calm" }));
    await calm.flush();
    const first = calm.text();
    assert.match(first, /Calm/);
    await calm.advance(400);
    assert.equal(calm.text(), first);
  } finally {
    await calm.dispose();
  }
});

test("F5: validation props show error text only when invalid", async () => {
  const app = await createTestApp({ width: 44, height: 10 });
  try {
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1, gap: 1 },
        h(Input, {
          id: "bad",
          placeholder: "bad",
          invalid: true,
          error: "Name is required",
        }),
        h(Input, {
          id: "good",
          placeholder: "good",
          invalid: false,
          error: "Should not show",
        }),
        h(Password, { id: "pw2", invalid: true, error: "Password too short" }),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /Name is required/);
    assert.match(frame, /Password too short/);
    assert.doesNotMatch(frame, /Should not show/);
  } finally {
    await app.dispose();
  }
});

test("F5: required empty field is invalid", async () => {
  const app = await createTestApp({ width: 44, height: 8 });
  try {
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Input, {
          id: "req",
          placeholder: "required",
          required: true,
          error: "Required field",
        }),
        h(Input, {
          id: "filled",
          value: "x",
          required: true,
          error: "Required field",
        }),
      ),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /Required field/);
  } finally {
    await app.dispose();
  }
});

test("validation tracks controlled and edited values and a reactive invalid override", async () => {
  const app = await createTestApp({ width: 60, height: 15 });
  try {
    const value = reactive("");
    const invalid = reactive(false);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h(Input, {
          id: "controlled",
          value,
          required: true,
          error: "input required",
        }),
        h(Textarea, { id: "area", required: true, error: "area required" }),
        h(Password, { id: "secret", required: true, error: "secret required" }),
        h(Input, { value: "ok", invalid, error: "external error" }),
      ),
    );
    await app.flush();
    assert.match(app.text(), /input required/);
    assert.match(app.text(), /area required/);
    assert.match(app.text(), /secret required/);
    value("filled");
    invalid(true);
    app.focus.set("area");
    await app.type("x");
    app.focus.set("secret");
    await app.type("x");
    assert.doesNotMatch(
      app.text(),
      /input required|area required|secret required/,
    );
    assert.match(app.text(), /external error/);
    value("");
    invalid(false);
    await app.flush();
    assert.match(app.text(), /input required/);
    assert.doesNotMatch(app.text(), /external error/);
  } finally {
    await app.dispose();
  }
});

test("controlled textarea and password validation follows programmatic changes", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const area = reactive("");
    const secret = reactive("");
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h(Textarea, { value: area, required: true, error: "empty area" }),
        h(Password, { value: secret, required: true, error: "empty secret" }),
      ),
    );
    await app.flush();
    assert.match(app.text(), /empty area/);
    assert.match(app.text(), /empty secret/);
    area("text");
    secret("private");
    await app.flush();
    assert.doesNotMatch(app.text(), /empty area|empty secret/);
    secret("");
    await app.flush();
    assert.match(app.text(), /empty secret/);
  } finally {
    await app.dispose();
  }
});

test("validation updates field color and preserves an explicit textColor", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    const invalid = reactive(false);
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h(Input, { value: "first", invalid }),
        h(Input, { value: "second", invalid, textColor: "#00ff00" }),
      ),
    );
    await app.flush();
    const colors = () =>
      app.testRenderer
        .captureSpans()
        .lines.slice(0, 2)
        .map((line) => [...line.spans[0]!.fg.buffer]);
    const before = colors();
    invalid(true);
    await app.flush();
    const after = colors();
    assert.notDeepEqual(after[0], before[0]);
    assert.deepEqual(after[1], before[1]);
    invalid(false);
    await app.flush();
    assert.deepEqual(colors()[0], before[0]);
  } finally {
    await app.dispose();
  }
});

test("F8+F13: Table windows rows by height and sorts by header press", async () => {
  const app = await createTestApp({ width: 40, height: 14 });
  try {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      name: `Row${String(i).padStart(2, "0")}`,
    }));
    app.mount(() =>
      h(Table, {
        id: "tbl",
        height: 3,
        columns: [{ key: "name", title: "Name", sortable: true }],
        rows,
      }),
    );
    await app.flush();
    let frame = app.text();
    assert.match(frame, /Row00/);
    assert.doesNotMatch(frame, /Row19/);
    app.focus.set("tbl");
    await app.pressArrow("down");
    await app.pressArrow("down");
    await app.pressArrow("down");
    frame = app.text();
    assert.match(frame, /Row03/);
    assert.doesNotMatch(frame, /Row00/);
  } finally {
    await app.dispose();
  }

  const sortApp = await createTestApp({ width: 40, height: 10 });
  try {
    sortApp.mount(() =>
      h(Table, {
        columns: [{ key: "name", title: "Name", sortable: true }],
        rows: [{ name: "Bob" }, { name: "Alice" }, { name: "Carol" }],
      }),
    );
    await sortApp.flush();
    await sortApp.click(2, 1);
    let frame = sortApp.text();
    assert.ok(
      frame.indexOf("Alice") < frame.indexOf("Bob"),
      "ascending after first header press",
    );
    await sortApp.click(2, 1);
    frame = sortApp.text();
    assert.ok(
      frame.indexOf("Carol") < frame.indexOf("Bob"),
      "descending after second header press",
    );
  } finally {
    await sortApp.dispose();
  }
});

test("F14: Table hides priority-0 columns below the collapse breakpoint", async () => {
  const app = await createTestApp({ width: 30, height: 10 });
  try {
    app.mount(() =>
      h(Table, {
        collapseBelow: 200,
        columns: [
          { key: "name", title: "Name", priority: 1 },
          { key: "secret", title: "SecretCol", priority: 0 },
        ],
        rows: [{ name: "VisibleName", secret: "hidden-value" }],
      }),
    );
    await app.flush();
    const frame = app.text();
    assert.match(frame, /VisibleName/);
    assert.doesNotMatch(frame, /SecretCol/);
    assert.doesNotMatch(frame, /hidden-value/);
  } finally {
    await app.dispose();
  }
});

test("F14: Select dropdown opens, navigates and closes on select", async () => {
  const app = await createTestApp({ width: 40, height: 12 });
  try {
    const selects: string[] = [];
    app.mount(() =>
      h(Select, {
        id: "choice",
        dropdown: true,
        options: ["Alpha", "Beta", "Gamma"],
        onSelect: (o: unknown) =>
          selects.push(String((o as { name?: unknown })?.name ?? o)),
      }),
    );
    await app.flush();
    let frame = app.text();
    assert.match(frame, /Alpha/);
    assert.doesNotMatch(frame, /Gamma/);
    app.focus.set("choice");
    await app.pressEnter();
    frame = app.text();
    assert.match(frame, /Gamma/);
    await app.pressArrow("down");
    await app.pressEnter();
    assert.deepEqual(selects, ["Beta"]);
    frame = app.text();
    assert.doesNotMatch(frame, /Gamma/);
  } finally {
    await app.dispose();
  }
});

test("dropdown flips above a trigger at the bottom of the terminal", async () => {
  const app = await createTestApp({ width: 30, height: 8 });
  try {
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", height: "100%", justifyContent: "flex-end" },
        h(Select, { id: "bottom", dropdown: true, options: ["Alpha", "Beta"] }),
      ),
    );
    await app.flush();
    app.focus.set("bottom");
    await app.pressEnter();
    assert.match(app.text(), /Beta/);
    assert.ok(app.text().indexOf("Beta") < app.text().lastIndexOf("Alpha"));
    await app.pressEscape();
    assert.doesNotMatch(app.text(), /Beta/);
  } finally {
    await app.dispose();
  }
});

test("dropdown shifts left when the trigger is near the right edge", async () => {
  const app = await createTestApp({ width: 30, height: 8 });
  try {
    app.mount(() =>
      h(
        "box",
        { width: "100%", alignItems: "flex-end", flexDirection: "column" },
        h(Select, {
          id: "right",
          width: 6,
          dropdown: true,
          options: ["One", "Long second choice"],
        }),
      ),
    );
    await app.flush();
    app.focus.set("right");
    await app.pressEnter();
    assert.match(app.text(), /Long second choice/);
  } finally {
    await app.dispose();
  }
});

test("long dropdown keeps the keyboard selection visible in a short terminal", async () => {
  const app = await createTestApp({ width: 30, height: 7 });
  try {
    let selected = -1;
    app.mount(() =>
      h(Select, {
        id: "long",
        dropdown: true,
        options: Array.from({ length: 10 }, (_, i) => `Option ${i}`),
        onSelect: (_option: unknown, index: number) => {
          selected = index;
        },
      }),
    );
    await app.flush();
    app.focus.set("long");
    await app.pressEnter();
    await app.press("end");
    assert.match(app.text(), /Option 9/);
    await app.pressEnter();
    assert.equal(selected, 9);
  } finally {
    await app.dispose();
  }
});

test("context menu fits the viewport and restores focus on Escape", async () => {
  const app = await createTestApp({ width: 30, height: 7 });
  try {
    const visible = reactive(false);
    let closed = 0;
    app.mount(() =>
      h(
        "box",
        null,
        h(Button, { id: "trigger" }, "Trigger"),
        h(ContextMenu, {
          x: 25,
          y: 5,
          visible,
          width: 20,
          items: [
            { label: "Disabled", disabled: true },
            { label: "Copy item" },
            { label: "Paste item" },
          ],
          onClose: () => {
            closed++;
            visible(false);
          },
        }),
      ),
    );
    await app.flush();
    app.focus.set("trigger");
    visible(true);
    await app.flush();
    assert.match(app.text(), /Copy item/);
    assert.match(app.text(), /Paste item/);
    assert.notEqual(app.focus.current(), "trigger");
    await app.pressEscape();
    assert.equal(closed, 1);
    assert.equal(app.focus.current(), "trigger");
    assert.doesNotMatch(app.text(), /Paste item/);
  } finally {
    await app.dispose();
  }
});

test("context menu accounts for an offset parent and terminal resize", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const visible = reactive(false);
    app.mount(() =>
      h(
        "box",
        { position: "absolute", left: 10, top: 2, width: 30, height: 8 },
        h(ContextMenu, {
          x: 25,
          y: 6,
          visible,
          width: 18,
          items: [{ label: "Fully visible" }],
          onClose: () => visible(false),
        }),
      ),
    );
    await app.flush();
    visible(true);
    await app.flush();
    assert.match(app.text(), /Fully visible/);
    await app.resize(30, 7);
    assert.match(app.text(), /Fully visible/);
  } finally {
    await app.dispose();
  }
});

test("long context menu scrolls focused items into view", async () => {
  const app = await createTestApp({ width: 30, height: 7 });
  try {
    app.mount(() =>
      h(ContextMenu, {
        width: 20,
        items: Array.from({ length: 10 }, (_, i) => ({ label: `Action ${i}` })),
        onClose: () => {},
      }),
    );
    await app.flush();
    for (let i = 0; i < 9; i++) await app.pressTab();
    assert.match(app.text(), /Action 9/);
  } finally {
    await app.dispose();
  }
});

test("F11: Tooltip follows hover/focus when no visible prop is given", async () => {
  const app = await createTestApp({ width: 44, height: 8 });
  try {
    app.mount(() =>
      h(Tooltip, { content: "TipText" }, h("text", null, "hoverme")),
    );
    await app.flush();
    assert.doesNotMatch(app.text(), /TipText/);
    await app.mouseMove(2, 0);
    assert.match(app.text(), /TipText/);
    await app.mouseMove(30, 6);
    assert.doesNotMatch(app.text(), /TipText/);
  } finally {
    await app.dispose();
  }
});

test("tooltip follows descendant keyboard focus and Escape dismisses it", async () => {
  const app = await createTestApp({ width: 44, height: 8 });
  try {
    app.mount(() =>
      h(
        "box",
        null,
        h(
          Tooltip,
          { content: "keyboard tip" },
          h(Button, { id: "tip-button" }, "Button"),
        ),
        h(Button, { id: "other" }, "Other"),
      ),
    );
    await app.flush();
    app.focus.set("tip-button");
    await app.flush();
    assert.match(app.text(), /keyboard tip/);
    await app.pressEscape();
    assert.doesNotMatch(app.text(), /keyboard tip/);
    app.focus.set("other");
    app.focus.set("tip-button");
    await app.flush();
    assert.match(app.text(), /keyboard tip/);
    app.focus.set("other");
    await app.flush();
    assert.doesNotMatch(app.text(), /keyboard tip/);
  } finally {
    await app.dispose();
  }
});

test("Escape dismisses a tooltip before its enclosing modal", async () => {
  const app = await createTestApp({ width: 44, height: 10 });
  try {
    let closed = 0;
    app.mount(() =>
      h(
        Modal,
        { onClose: () => closed++ },
        h(
          Tooltip,
          { content: "modal tip" },
          h(Button, { id: "modal-tip" }, "Button"),
        ),
      ),
    );
    await app.flush();
    app.focus.set("modal-tip");
    await app.flush();
    assert.match(app.text(), /modal tip/);
    await app.pressEscape();
    assert.doesNotMatch(app.text(), /modal tip/);
    assert.equal(closed, 0);
    await app.pressEscape();
    assert.equal(closed, 1);
  } finally {
    await app.dispose();
  }
});

test("F11: CopyButton copies via app.copy and reports", async () => {
  const app = await createTestApp({ width: 44, height: 8 });
  try {
    const calls: [string, boolean][] = [];
    app.mount(() =>
      h(CopyButton, {
        id: "copy-btn",
        text: "hello-copy",
        onCopy: (t: string, ok: boolean) => calls.push([t, ok]),
      }),
    );
    await app.flush();
    app.focus.set("copy-btn");
    await app.pressEnter();
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.[0], "hello-copy");
    assert.equal(typeof calls[0]?.[1], "boolean");
  } finally {
    await app.dispose();
  }
});

test("F11: ThemeToggle cycles themes", async () => {
  const app = await createTestApp({ width: 44, height: 8 });
  try {
    app.mount(() => h(ThemeToggle, { id: "tt", themes: ["dark", "nord"] }));
    await app.flush();
    assert.equal(app.theme.get().name, "dark");
    app.focus.set("tt");
    await app.pressEnter();
    assert.equal(app.theme.get().name, "nord");
    await app.pressEnter();
    assert.equal(app.theme.get().name, "dark");
  } finally {
    await app.dispose();
  }
});

test("F12: Accordion toggles sections (single-open by default)", async () => {
  const app = await createTestApp({ width: 44, height: 12 });
  try {
    app.mount(() =>
      h(Accordion, {
        items: [
          { title: "First", content: h("text", null, "FirstBody") },
          { title: "Second", content: h("text", null, "SecondBody") },
        ],
      }),
    );
    await app.flush();
    assert.doesNotMatch(app.text(), /FirstBody/);
    await app.click(2, 0);
    assert.match(app.text(), /FirstBody/);
    await app.click(2, 2);
    assert.match(app.text(), /SecondBody/);
    assert.doesNotMatch(app.text(), /FirstBody/);
  } finally {
    await app.dispose();
  }
});

test("F12: Carousel switches slides with arrows and wraps", async () => {
  const app = await createTestApp({ width: 44, height: 10 });
  try {
    app.mount(() =>
      h(Carousel, {
        id: "car",
        items: [h("text", null, "SlideOne"), h("text", null, "SlideTwo")],
      }),
    );
    await app.flush();
    assert.match(app.text(), /SlideOne/);
    assert.doesNotMatch(app.text(), /SlideTwo/);
    app.focus.set("car");
    await app.pressArrow("right");
    assert.match(app.text(), /SlideTwo/);
    await app.pressArrow("right");
    assert.match(app.text(), /SlideOne/);
  } finally {
    await app.dispose();
  }
});

test("F12: ProgressRing fills proportionally and reacts to signal", async () => {
  const app = await createTestApp({ width: 30, height: 10 });
  try {
    const value = reactive(25);
    app.mount(() => h(ProgressRing, { value, label: "Load" }));
    await app.flush();
    assert.match(app.text(), /25%/);
    const before = (app.text().match(/█/g) ?? []).length;
    value(100);
    await app.flush();
    const after = (app.text().match(/█/g) ?? []).length;
    assert.ok(
      after > before,
      `ring should fill more at 100% (${before} -> ${after})`,
    );
    assert.match(app.text(), /100%/);
  } finally {
    await app.dispose();
  }
});
