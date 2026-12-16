// deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
import { createApp, h, reactive, getValue, Button } from "hydro-tui";

const app = await createApp({ theme: "catppuccin" });
const count = reactive(0);
const bump = (delta: number) => count((getValue(count) ?? 0) + delta);

app.mount(() => (
  <box
    flexDirection="column"
    border="rounded"
    borderColor="primary"
    padding={1}
    gap={1}
    width={40}
  >
    <text bold color="primary">
      Counter
    </text>
    <text>
      Count:{" "}
      <span bold color="cyan">
        {app.bind(count)}
      </span>
    </text>
    <box flexDirection="row" gap={1}>
      <Button id="dec" onPress={() => bump(-1)}>
        -1
      </Button>
      <Button id="inc" autoFocus onPress={() => bump(1)}>
        +1
      </Button>
      <Button id="reset" onPress={() => count(0)}>
        Reset
      </Button>
    </box>
    <text color="muted">
      Tab to move focus · Enter/Space activates · q quits
    </text>
  </box>
));

app.keymap({
  q: () => app.exit(),
  "+": () => bump(1),
  "-": () => bump(-1),
});
process.exitCode = await app.readExit();
app.dispose();
