import {
  createApp,
  // deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
  h,
  reactive,
  fade,
  slide,
  presence,
  Button,
} from "hydro-tui";

const app = await createApp({ theme: "solarized" });
const showFade = reactive(true);
const showSlide = reactive(true);

app.mount(() => (
  <box
    flexDirection="column"
    border="rounded"
    borderColor="info"
    padding={1}
    gap={1}
    width={54}
  >
    <text bold color="info">
      Presence transitions
    </text>
    <box flexDirection="row" gap={1}>
      <Button
        id="fade-toggle"
        autoFocus
        onPress={() => showFade((v: boolean | undefined) => !v)}
      >
        Toggle fade
      </Button>
      <Button
        id="slide-toggle"
        onPress={() => showSlide((v: boolean | undefined) => !v)}
      >
        Toggle slide
      </Button>
    </box>
    {presence(
      showFade,
      { enter: fade({ duration: 250 }), exit: fade({ duration: 180 }) },
      () => (
        <box border="rounded" borderColor="success" padding={1}>
          <text color="success">Fading panel — exit plays before unmount</text>
        </box>
      ),
    )}
    {presence(
      showSlide,
      {
        enter: slide({ from: "left", duration: 280 }),
        exit: slide({ from: "right", duration: 200 }),
      },
      () => (
        <box border="rounded" borderColor="warning" padding={1}>
          <text color="warning">Sliding panel — interrupt it mid-flight</text>
        </box>
      ),
    )}
    <text color="muted">Toggle rapidly to reverse transitions · q quits</text>
  </box>
));

app.keymap({ q: () => app.exit() });
process.exitCode = await app.readExit();
app.dispose();
