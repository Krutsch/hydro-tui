import { test } from "node:test";
import assert from "node:assert/strict";
import {
  h,
  reactive,
  getValue,
  AppShell,
  Sidebar,
  Header,
  Footer,
  Button,
  Modal,
  ScreenManager,
} from "hydro-tui";
import { createTestApp } from "hydro-tui/testing";

test("keymaps override default Tab and Ctrl+C handling", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    app.mount(() =>
      h(
        "box",
        null,
        h(Button, { id: "first", autoFocus: true }, "First"),
        h(Button, { id: "second" }, "Second"),
      ),
    );
    await app.flush();
    const seen: string[] = [];
    app.keymap({
      tab: () => seen.push("tab"),
      "ctrl+c": () => seen.push("ctrl+c"),
    });
    await app.pressTab();
    assert.equal(app.focus.current(), "first");
    await app.press("ctrl+c");
    assert.equal(app.exiting, false);
    assert.deepEqual(seen, ["tab", "ctrl+c"]);
  } finally {
    await app.dispose();
  }
});

test("showcase structure: hidden modal does not steal focus or break navigation", async () => {
  const app = await createTestApp({ width: 70, height: 20 });
  try {
    const screen = reactive<string>("overview");
    const modalOpen = reactive(false);
    app.mount(() =>
      h(
        AppShell,
        {
          showBorder: true,
          header: h(Header, { title: "hydro-tui", subtitle: "showcase" }),
          sidebar: h(Sidebar, {
            title: "Navigation",
            items: [
              { label: "Overview", id: "overview" },
              { label: "Activity", id: "activity" },
              { label: "Settings", id: "settings" },
            ],
            selected: screen,
            onSelect: (item: string | { id?: unknown; label?: string }) =>
              screen(
                String(
                  typeof item === "string"
                    ? item
                    : (item.id ?? item.label ?? ""),
                ),
              ),
          }),
          footer: h(Footer, { hints: ["navigate", "Enter select"] }),
        },
        h(
          "box",
          { flexDirection: "column", padding: 1 },
          app.block(screen, (name) =>
            h(
              "text",
              null,
              name === "activity"
                ? "ACTIVITY-SCREEN"
                : name === "settings"
                  ? "SETTINGS-SCREEN"
                  : "OVERVIEW-SCREEN",
            ),
          ),
        ),
        h(
          Modal,
          {
            visible: modalOpen,
            title: "Confirm",
            onClose: () => modalOpen(false),
          },
          h(
            Button,
            {
              id: "modal-ok",
              autoFocus: true,
              onPress: () => modalOpen(false),
            },
            "OK",
          ),
        ),
      ),
    );
    await app.flush();
    // The hidden modal's autoFocus button must NOT take initial focus;
    // instead the first sidebar row auto-focuses.
    assert.notEqual(app.focus.current(), undefined);
    assert.notEqual(app.focus.current(), "modal-ok");
    // Selection follows focus: Tab to the next row, then ArrowDown selects.
    await app.pressTab();
    await app.pressArrow("down");
    assert.equal(getValue(screen), "settings");
    await app.flush();
    assert.match(app.text(), /SETTINGS-SCREEN/);
    // Mouse click on the Settings row also navigates.
    const rowIdx = app
      .text()
      .split("\n")
      .findIndex((l) => l.includes("Settings"));
    assert.ok(rowIdx >= 0);
    await app.click(3, rowIdx);
    assert.equal(getValue(screen), "settings");
    // Tab-cycling never lands on the hidden modal button.
    const seen = new Set<string | undefined>();
    for (let i = 0; i < 10; i++) {
      await app.pressTab();
      seen.add(app.focus.current());
    }
    assert.equal(seen.has("modal-ok"), false);
    // No ghost table borders remain after leaving the overview screen.
    assert.doesNotMatch(app.text(), /┌/);
    // Showing the modal traps focus inside it (existing behavior preserved).
    modalOpen(true);
    await app.flush();
    assert.equal(app.focus.current(), "modal-ok");
  } finally {
    await app.dispose();
  }
});

test("hidden ScreenManager screen buttons are not tabbable until shown", async () => {
  const app = await createTestApp({ width: 44, height: 10 });
  try {
    const screen = reactive<string>("one");
    app.mount(() =>
      h(ScreenManager, {
        screen,
        screens: {
          one: h(Button, { id: "btn-one" }, "One"),
          two: h(Button, { id: "btn-two", autoFocus: true }, "Two"),
        },
      }),
    );
    await app.flush();
    await app.advance(300);
    // btn-two is autoFocus but hidden: it must not receive focus.
    assert.notEqual(app.focus.current(), "btn-two");
    const collectCycle = async (presses: number) => {
      const seen = new Set<string | undefined>();
      for (let i = 0; i < presses; i++) {
        await app.pressTab();
        seen.add(app.focus.current());
      }
      return seen;
    };
    const before = await collectCycle(6);
    assert.equal(before.has("btn-two"), false);
    assert.equal(before.has("btn-one"), true);
    screen("two");
    await app.flush();
    await app.advance(300);
    const after = await collectCycle(6);
    assert.equal(after.has("btn-two"), true);
  } finally {
    await app.dispose();
  }
});

test("first arrow from no focus selects only the first row (no double move)", async () => {
  const app = await createTestApp({ width: 44, height: 10 });
  try {
    const screen = reactive<string>("overview");
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", padding: 1 },
        h(Button, { id: "row-overview" }, "Overview"),
        h(Button, { id: "row-activity" }, "Activity"),
      ),
    );
    await app.flush();
    assert.equal(app.focus.current(), undefined);
    await app.pressArrow("down");
    assert.equal(app.focus.current(), "row-overview");
    await app.pressArrow("down");
    assert.equal(app.focus.current(), "row-activity");
    void screen;
  } finally {
    await app.dispose();
  }
});

test("Sidebar arrows select immediately (selection follows focus)", async () => {
  const { Sidebar } = await import("hydro-tui");
  const app = await createTestApp({ width: 44, height: 12 });
  try {
    const selected = reactive<string>("a");
    const selects: string[] = [];
    app.mount(() =>
      h(Sidebar, {
        items: [
          { label: "Alpha", id: "a" },
          { label: "Beta", id: "b", disabled: true },
          { label: "Gamma", id: "c" },
        ],
        selected,
        onSelect: (item: string | { id?: unknown; label?: string }) => {
          const id = String(
            typeof item === "string" ? item : (item.id ?? item.label ?? ""),
          );
          selects.push(id);
          selected(id);
        },
      }),
    );
    await app.flush();
    // First row auto-focuses on mount; one ArrowDown selects Gamma
    // (skipping disabled Beta) with no Enter press needed.
    await app.pressArrow("down");
    assert.deepEqual(selects, ["c"]);
    assert.equal(getValue(selected), "c");
    // Clamped at the end: another ArrowDown does not wrap or re-select.
    await app.pressArrow("down");
    assert.deepEqual(selects, ["c"]);
    // ArrowUp goes back to Alpha (skipping Beta again).
    await app.pressArrow("up");
    assert.deepEqual(selects, ["c", "a"]);
    // End jumps to the last enabled item.
    await app.press("end");
    assert.deepEqual(selects, ["c", "a", "c"]);
    // Home jumps back to the first.
    await app.press("home");
    assert.deepEqual(selects, ["c", "a", "c", "a"]);
  } finally {
    await app.dispose();
  }
});

test("CommandPalette arrows move the active highlight and Enter runs it", async () => {
  const { CommandPalette } = await import("hydro-tui");
  const app = await createTestApp({ width: 60, height: 16 });
  try {
    const ran: string[] = [];
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", height: "100%" },
        h(CommandPalette, {
          visible: true,
          commands: [
            { label: "AlphaCmd", action: () => ran.push("alpha") },
            { label: "BetaCmd", action: () => ran.push("beta") },
            { label: "GammaCmd", action: () => ran.push("gamma") },
          ],
        }),
      ),
    );
    await app.flush();
    // Highlight starts on the first row (marker ▸ on AlphaCmd line).
    const markedLine = () =>
      app
        .text()
        .split("\n")
        .find((l) => l.includes("▸")) ?? "";
    assert.match(markedLine(), /AlphaCmd/);
    // Input is auto-focused: ArrowDown moves the highlight to BetaCmd.
    await app.pressArrow("down");
    assert.match(markedLine(), /BetaCmd/);
    await app.pressArrow("down");
    assert.match(markedLine(), /GammaCmd/);
    // Clamped at the bottom.
    await app.pressArrow("down");
    assert.match(markedLine(), /GammaCmd/);
    await app.pressArrow("up");
    assert.match(markedLine(), /BetaCmd/);
    // Enter runs the highlighted command, not the first.
    await app.pressEnter();
    assert.deepEqual(ran, ["beta"]);
    // Typing a filter resets the highlight to the first match.
    await app.type("gam");
    await app.flush();
    assert.match(markedLine(), /GammaCmd/);
  } finally {
    await app.dispose();
  }
});

test("CommandPalette focuses its input when opened via signal", async () => {
  const { CommandPalette } = await import("hydro-tui");
  const app = await createTestApp({ width: 60, height: 16 });
  try {
    const open = reactive(false);
    const ran: string[] = [];
    app.mount(() =>
      h(
        "box",
        { flexDirection: "column", height: "100%" },
        h(CommandPalette, {
          visible: open,
          commands: [
            { label: "AlphaCmd", action: () => ran.push("alpha") },
            { label: "BetaCmd", action: () => ran.push("beta") },
          ],
          onClose: () => open(false),
        }),
      ),
    );
    await app.flush();
    assert.doesNotMatch(app.text(), /AlphaCmd/);
    open(true);
    await app.flush();
    await app.advance(250);
    assert.match(app.text(), /AlphaCmd/);
    const markedLine = () =>
      app
        .text()
        .split("\n")
        .find((l) => l.includes("▸")) ?? "";
    assert.match(markedLine(), /AlphaCmd/);
    await app.pressArrow("down");
    assert.match(markedLine(), /BetaCmd/);
    await app.pressEnter();
    assert.deepEqual(ran, ["beta"]);
    assert.equal(getValue(open), false);
    await app.advance(300);
    // Focus must not strand on the now-hidden palette input.
    assert.equal(app.focus.current(), undefined);
  } finally {
    await app.dispose();
  }
});
