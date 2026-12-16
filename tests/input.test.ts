import { test } from "node:test";
import assert from "node:assert/strict";
import {
  h,
  reactive,
  getValue,
  Input,
  Textarea,
  Password,
  Select,
  Tabs,
  Checkbox,
  Switch,
  Slider,
} from "hydro-tui";
import { createTestApp } from "hydro-tui/testing";

test("input typing updates controlled signal and submits on Enter", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const name = reactive("");
    let submitted = "";
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Input, {
          id: "name",
          placeholder: "your name",
          value: name,
          onInput: (v: string) => name(v),
          onSubmit: (v: string) => {
            submitted = v;
          },
        }),
        h("text", null, "Hello, ", app.bind(name), "!"),
      ),
    );
    await app.flush();
    app.focus.set("name");
    await app.type("Ada");
    assert.equal(getValue(name), "Ada");
    assert.match(app.text(), /Hello, Ada!/);
    await app.pressEnter();
    assert.equal(submitted, "Ada");
  } finally {
    await app.dispose();
  }
});

test("textarea shows initial value", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    app.mount(() =>
      h(Textarea, { id: "bio", placeholder: "bio", initialValue: "hello bio" }),
    );
    await app.flush();
    assert.match(app.text(), /hello bio/);
  } finally {
    await app.dispose();
  }
});

test("select arrow navigation emits onChange and Enter emits onSelect", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const changes: number[] = [];
    const selects: string[] = [];
    app.mount(() =>
      h(Select, {
        id: "choice",
        options: ["Alpha", "Beta", "Gamma"],
        onChange: (_o: unknown, i: number) => changes.push(i),
        onSelect: (o: unknown) =>
          selects.push(String((o as { name?: unknown } | null)?.name ?? o)),
      }),
    );
    await app.flush();
    assert.match(app.text(), /Alpha/);
    app.focus.set("choice");
    await app.pressArrow("down");
    assert.deepEqual(changes, [1]);
    await app.pressEnter();
    assert.deepEqual(selects, ["Beta"]);
  } finally {
    await app.dispose();
  }
});

test("tabs left/right navigation emits onChange", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const changes: number[] = [];
    app.mount(() =>
      h(Tabs, {
        id: "t",
        options: [
          { label: "One", description: "first-desc" },
          { label: "Two", description: "second-desc" },
        ],
        onChange: (_o: unknown, i: number) => changes.push(i),
      }),
    );
    await app.flush();
    assert.match(app.text(), /first-desc/);
    app.focus.set("t");
    await app.pressArrow("right");
    assert.deepEqual(changes, [1]);
    assert.match(app.text(), /second-desc/);
  } finally {
    await app.dispose();
  }
});

test("checkbox toggles on Enter", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const values: boolean[] = [];
    app.mount(() =>
      h(Checkbox, {
        id: "agree",
        label: "I agree",
        onChange: (v: boolean) => values.push(v),
      }),
    );
    await app.flush();
    assert.match(app.text(), /I agree/);
    app.focus.set("agree");
    await app.pressEnter();
    assert.deepEqual(values, [true]);
    assert.match(app.text(), /☑/);
    await app.pressEnter();
    assert.deepEqual(values, [true, false]);
  } finally {
    await app.dispose();
  }
});

test("switch toggles and shows label", async () => {
  const app = await createTestApp({ width: 40, height: 6 });
  try {
    app.mount(() => h(Switch, { id: "sw", label: "Wi-Fi" }));
    await app.flush();
    assert.match(app.text(), /Wi-Fi/);
    app.focus.set("sw");
    await app.pressEnter();
    await app.flush();
    assert.match(app.text(), /ON/);
  } finally {
    await app.dispose();
  }
});

test("slider mouse click emits onChange", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const changes: number[] = [];
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Slider, {
          id: "vol",
          min: 0,
          max: 100,
          value: 50,
          onChange: (v: number) => changes.push(v),
        }),
      ),
    );
    await app.flush();
    await app.click(10, 1);
    assert.ok(
      changes.length >= 1,
      `expected slider change, got ${JSON.stringify(changes)}`,
    );
    assert.ok(changes[0]! > 5 && changes[0]! < 60);
  } finally {
    await app.dispose();
  }
});

test("tab traversal cycles focus and keymap fires", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    let saved = 0;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Input, { id: "first", placeholder: "first" }),
        h(Input, { id: "second", placeholder: "second" }),
      ),
    );
    await app.flush();
    app.keymap({
      "ctrl+s": () => {
        saved++;
      },
    });
    await app.pressTab();
    assert.equal(app.focus.current(), "first");
    await app.pressTab();
    assert.equal(app.focus.current(), "second");
    await app.press("ctrl+s");
    assert.equal(saved, 1);
  } finally {
    await app.dispose();
  }
});

test("mouse click presses a pressable box", async () => {
  const app = await createTestApp({ width: 30, height: 8 });
  try {
    let presses = 0;
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column" },
        h(
          "box",
          {
            width: 16,
            height: 3,
            border: "rounded",
            onPress: () => {
              presses++;
            },
          },
          h("text", null, "Click me"),
        ),
      ),
    );
    await app.flush();
    await app.click(3, 1);
    assert.equal(presses, 1);
  } finally {
    await app.dispose();
  }
});

test("password masks display, submits real value, follows controlled signal", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const pw = reactive("");
    let submitted = "";
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Password, {
          id: "pw",
          value: pw,
          onInput: (v: string) => pw(v),
          onSubmit: (v: string) => {
            submitted = v;
          },
        }),
      ),
    );
    await app.flush();
    app.focus.set("pw");
    await app.type("secret");
    assert.equal(getValue(pw), "secret");
    assert.match(app.text(), /••••••/);
    assert.doesNotMatch(app.text(), /secret/);
    await app.pressBackspace();
    assert.equal(getValue(pw), "secre");
    await app.pressEnter();
    assert.equal(submitted, "secre");
    pw("external");
    await app.flush();
    assert.match(app.text(), /••••••••/);
  } finally {
    await app.dispose();
  }
});

test("slider adjusts with arrow keys by step", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const val = reactive(50);
    const changes: number[] = [];
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Slider, {
          id: "vol",
          value: val,
          min: 0,
          max: 100,
          step: 5,
          onChange: (v: number) => changes.push(v),
          onInput: (v: number) => val(v),
        }),
      ),
    );
    await app.flush();
    app.focus.set("vol");
    await app.pressArrow("right");
    await app.pressArrow("right");
    await app.pressArrow("left");
    assert.deepEqual(changes, [55, 60, 55]);
    assert.equal(getValue(val), 55);
  } finally {
    await app.dispose();
  }
});

test("select skips disabled options", async () => {
  const app = await createTestApp({ width: 40, height: 10 });
  try {
    const changes: number[] = [];
    app.mount(() =>
      h(Select, {
        id: "s",
        options: [
          { label: "A" },
          { label: "B", disabled: true },
          { label: "C" },
        ],
        onChange: (_o: unknown, i: number) => changes.push(i),
      }),
    );
    await app.flush();
    app.focus.set("s");
    await app.pressArrow("down");
    assert.deepEqual(changes, [2]);
    await app.pressArrow("up");
    assert.deepEqual(changes, [2, 0]);
  } finally {
    await app.dispose();
  }
});

test("keymap plus, ctrl-plus and alt combos fire and unsubscribe works", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    let plus = 0,
      ctrlPlus = 0,
      altX = 0;
    app.mount(() => h("text", null, "x"));
    await app.flush();
    const unsubscribe = app.keymap({
      "+": () => {
        plus++;
      },
      "ctrl++": () => {
        ctrlPlus++;
      },
      "alt+x": () => {
        altX++;
      },
    });
    await app.press("+");
    await app.press("ctrl++");
    await app.press("alt+x");
    assert.equal(plus, 1);
    assert.equal(ctrlPlus, 1);
    assert.equal(altX, 1);
    unsubscribe();
    await app.press("+");
    assert.equal(plus, 1);
  } finally {
    await app.dispose();
  }
});

test("controlled input follows external signal changes", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    const name = reactive("initial");
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Input, { id: "n", value: name, onInput: (v: string) => name(v) }),
      ),
    );
    await app.flush();
    assert.match(app.text(), /initial/);
    name("replaced");
    await app.flush();
    assert.match(app.text(), /replaced/);
    assert.doesNotMatch(app.text(), /initial/);
  } finally {
    await app.dispose();
  }
});

test("shift+tab traverses focus backwards", async () => {
  const app = await createTestApp({ width: 40, height: 8 });
  try {
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Input, { id: "first", placeholder: "first" }),
        h(Input, { id: "second", placeholder: "second" }),
      ),
    );
    await app.flush();
    app.focus.set("second");
    await app.pressTab({ shift: true });
    assert.equal(app.focus.current(), "first");
  } finally {
    await app.dispose();
  }
});
