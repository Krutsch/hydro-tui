import {
  createApp,
  // deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
  h,
  reactive,
  getValue,
  animate,
  spring,
  Button,
  Progress,
} from "hydro-tui";

const app = await createApp({ theme: "dracula" });
const expanded = reactive(false);
const progress = reactive(0);
const bounce = reactive(false);

function runProgress() {
  const state = { v: getValue(progress) ?? 0 };
  animate(
    state,
    { v: 100 },
    {
      duration: 1200,
      easing: "easeOutCubic",
      // state.v holds the tween's presented value on every frame.
      onUpdate: () => progress(Math.round(state.v)),
    },
  );
}

app.mount(() => (
  <box
    flexDirection="column"
    border="rounded"
    borderColor="secondary"
    padding={1}
    gap={1}
    width={56}
  >
    <text bold color="secondary">
      Motion playground
    </text>
    <text color="muted">Implicit width animation (linear)</text>
    <box
      width={app.bind(expanded, (v: boolean | undefined) => (v ? 40 : 12))}
      height={3}
      border="rounded"
      borderColor="primary"
      animate={{ width: { duration: 350, easing: "easeOutCubic" } }}
    >
      <text>panel</text>
    </box>
    <text color="muted">Spring translateX</text>
    <box
      translateX={app.bind(bounce, (v: boolean | undefined) => (v ? 18 : 0))}
      animate={{ translateX: spring.snappy() }}
    >
      <text color="primary">● spring</text>
    </box>
    <text color="muted">Explicit animate()</text>
    <Progress value={progress} width={30} label="Progress" />
    <box flexDirection="row" gap={1}>
      <Button
        id="expand"
        autoFocus
        onPress={() => expanded((v: boolean | undefined) => !v)}
      >
        Toggle panel
      </Button>
      <Button
        id="bounce"
        onPress={() => bounce((v: boolean | undefined) => !v)}
      >
        Bounce
      </Button>
      <Button id="run" onPress={runProgress}>
        Run progress
      </Button>
    </box>
    <text color="muted">q quit · animations stop when idle</text>
  </box>
));

app.keymap({ q: () => app.exit() });
process.exitCode = await app.readExit();
app.dispose();
