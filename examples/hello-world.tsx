// deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
import { createApp, h } from "hydro-tui";

const app = await createApp({ theme: "dark" });

app.mount(() => (
  <box
    flexDirection="column"
    border="rounded"
    borderColor="primary"
    padding={1}
    gap={1}
    width={48}
  >
    <text bold color="primary">
      Hello, hydro-tui!
    </text>
    <text color="muted">A reactive terminal UI framework for Hydro.js,</text>
    <text color="muted">rendered by OpenTUI.</text>
    <text>
      <span color="success" bold>
        ✓
      </span>{" "}
      Fine-grained reactivity
    </text>
    <text>
      <span color="success" bold>
        ✓
      </span>{" "}
      Flexbox layout, themes and motion
    </text>
    <text color="muted">Press q or Ctrl+C to exit.</text>
  </box>
));

app.keymap({ q: () => app.exit() });
process.exitCode = await app.readExit();
app.dispose();
