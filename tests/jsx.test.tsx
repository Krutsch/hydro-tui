import { test } from "node:test";
import assert from "node:assert/strict";
// deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
import { Fragment, h, reactive } from "hydro-tui";
import { Fragment as RuntimeFragment, jsx, jsxs } from "hydro-tui/jsx-runtime";
import { Fragment as DevFragment, jsxDEV } from "hydro-tui/jsx-dev-runtime";
import { createTestApp } from "hydro-tui/testing";

test("classic JSX fragments preserve order around a reactive block", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    const show = reactive(false);
    app.mount(() => (
      <box flexDirection="column">
        <text>first</text>
        {app.block(
          show,
          (visible) =>
            visible && (
              <>
                <text>middle</text>
                <text>extra</text>
              </>
            ),
        )}
        <text>last</text>
      </box>
    ));
    await app.flush();
    assert.match(app.text(), /first[\s\S]*last/);
    assert.doesNotMatch(app.text(), /middle/);
    show(true);
    await app.flush();
    assert.match(app.text(), /first[\s\S]*middle[\s\S]*extra[\s\S]*last/);
  } finally {
    await app.dispose();
  }
});

test("automatic JSX entry points render fragments in the terminal app", async () => {
  const app = await createTestApp({ width: 30, height: 6 });
  try {
    app.mount(() =>
      jsx("box", {
        flexDirection: "column",
        children: jsxs(RuntimeFragment, {
          children: [
            jsx("text", { children: "first" }),
            jsxDEV(DevFragment, {
              children: jsxDEV("text", { children: "last" }),
            }),
          ],
        }),
      }),
    );
    await app.flush();
    assert.match(app.text(), /first[\s\S]*last/);
  } finally {
    await app.dispose();
  }
});

test("reactive bindings inside a nested span update the outer text", async () => {
  const app = await createTestApp({ width: 30, height: 3 });
  try {
    const count = reactive(0);
    app.mount(() => (
      <text>
        Count: <span bold>{app.bind(count)}</span>
      </text>
    ));
    await app.flush();
    assert.match(app.text(), /Count: 0/);
    count(7);
    await app.flush();
    assert.match(app.text(), /Count: 7/);
  } finally {
    await app.dispose();
  }
});
