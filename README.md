# hydro-tui

Build reactive terminal interfaces with [Hydro.js](https://www.npmjs.com/package/hydro-js) signals and [OpenTUI](https://github.com/anomalyco/opentui).

[Try the interactive browser demo on CodePen](https://codepen.io/editor/FabianK/pen/01a27dc6-287c-7419-8bc0-72214a6fd457).

- Fine-grained bindings update terminal text and properties without a virtual DOM.
- Built-in inputs, overlays, data viewers, and charts.
- Animations, springs, presence transitions, and reduced-motion support.
- Headless testing with simulated input and a manual clock.

## Requirements

- Bun 1.3.14 or newer, or Node.js 26.9.0 or newer. Node.js 26.4–26.8
  requires `--experimental-ffi`; Node.js 26.9.0 enables FFI by default.
- An ESM JavaScript or TypeScript project.

## Install

```sh
npm install hydro-tui hydro-js
```

## Quick start

For classic JSX, configure TypeScript:

```jsonc
{
  "compilerOptions": {
    "jsx": "react",
    "jsxFactory": "h",
    "jsxFragmentFactory": "Fragment",
  },
}
```

```tsx
// counter.tsx
import { Button, createApp, getValue, h, reactive } from "hydro-tui";

const app = await createApp();
const count = reactive(0);

app.mount(() => (
  <box flexDirection="column" border="rounded" padding={1} gap={1}>
    <text>Count: {app.bind(count)}</text>
    <Button autoFocus onPress={() => count((getValue(count) ?? 0) + 1)}>
      Increment
    </Button>
    <Button onPress={() => app.exit()}>Exit</Button>
  </box>
));

app.keymap({ q: () => app.exit() });
process.exitCode = await app.readExit();
app.dispose();
```

Run with `bun run counter.tsx`, or compile the TSX before running it with
Node.js. For automatic JSX instead, use `"jsx": "react-jsx"` and
`"jsxImportSource": "hydro-tui"`. Neither mode requires React.

Create JSX inside `app.mount()`, `app.block()`, or a component called from
them. Read signals with `getValue(signal)` and write with `signal(value)` or
`signal(previous => next)`. `app.bind()` updates a value or property;
`app.block()` updates a conditional subtree.

After `app.exit()`, the app cannot be remounted. If an exit listener throws,
the error is propagated after teardown is attempted, and `app.readExit()`
still resolves with the requested code.

## Interaction

`Tab` and `Shift+Tab` move focus; arrow keys navigate spatially unless the
focused widget uses them. `Ctrl+C` exits. Use `id`, `order`, and `group` to
identify and organize focusable elements, and `app.focus` to move focus
programmatically. Keymaps accept combinations such as `ctrl+s` and `escape`;
Alt, Option, Meta, and Cmd normalize to `alt`.

## Plain output and snapshots

When stdout is not a TTY, `createApp()` renders one plain-text frame after
mounting, writes it to stdout, and exits. This mode is noninteractive and does
not stream later updates. Use `output: "terminal"` or `output: "plain"` to
override detection. Auto-detection does not replace custom renderers or
backends.

Terminal apps render on demand, with a default maximum of 600 frames per
second. This reduces input latency but can increase CPU usage during rapid
updates. Set `maxFps: 240` on `createApp()` to restore the previous limit.
`targetFps` controls OpenTUI's live render
loop, while `motion.fps` controls animation updates; both default to 30.
Existing custom renderers retain their own frame-rate settings.

For a string instead of stdout:

```tsx
import { h, renderToString } from "hydro-tui";

const text = await renderToString(() => <text>Hello!</text>, {
  width: 80,
  height: 24,
});
```

The callback also receives the app, allowing `app.bind()`. Snapshots use an
80 × 24 viewport by default; content outside it is clipped. Trailing whitespace
and blank lines are removed, motion is reduced, and terminal escape sequences
are omitted.

## Styling and themes

Use OpenTUI/Yoga-style props for layout, borders, colors, and text attributes.
Interactive elements also support `hover`, `focus`, and `pressed` styles:

```tsx
<box
  onPress={() => {}}
  hover={{ backgroundColor: "surfaceHover" }}
  focus={{ borderColor: "focus" }}
/>
```

Color props accept theme tokens such as `primary`, `success`, and `muted`.
Built-in themes are `dark`, `light`, `dracula`, `nord`, `catppuccin`,
`solarized`, `monochrome`, and `terminal`. Their `text`, `muted`, and `primary`
colors meet a 4.5:1 contrast ratio against `background` and `surface`.
Use `contrastRatio()` to check other combinations and `defineTheme()` or
`defineVariants()` to customize styles. Without an explicit theme, the
`COLORFGBG` hint selects a light or dark default.

Environment variables: `HYDRO_TUI_THEME`, `HYDRO_TUI_FPS`, `COLORFGBG`,
`NO_COLOR`, `NO_UNICODE=1`, `NO_MOTION=1`, and
`HYDRO_TUI_REDUCED_MOTION=1`.

## Motion

Bind a property and add `animate` for implicit animation:

```tsx
import { spring } from "hydro-tui/motion";

<box
  width={app.bind(expanded, (open) => (open ? 40 : 12))}
  animate={{ width: spring.snappy() }}
/>;
```

For explicit animation, use `animate(target, properties, options)`, which
returns a handle with `pause`, `resume`, `reverse`, `finish`, `cancel`, and
`finished`. `presence()` supports enter and exit transitions; `sequence`,
`parallel`, `stagger`, and `timeline` compose animations. Set
`motion: { reducedMotion: true }` or `NO_MOTION=1` to apply final values
immediately, including when reversing or retargeting a handle. Set
`motion.duration` to change the default duration in milliseconds for both
explicit and implicit tweens. A per-animation duration takes precedence.

`app.motion.clear()` cancels active animations and deferred callbacks.
Pending `finished` and `app.motion.wait()` promises settle on cancellation;
queued stagger and timeline steps do not start.
If a running timeline step fails, `timeline.play()` rejects and stops
scheduling future steps.

## Components

Components are exported from `hydro-tui` and `hydro-tui/components`.
Lowercase intrinsic tags such as `<box>` and `<select>` are also available.

- **Primitives:** `Box`, `Text`, `Span`, `Row`, `Column`, `Stack`, `Spacer`,
  `Divider`, `ScrollBox`, `Static`, `Center`, `Link`, `MarkupText`.
- **Inputs:** `Button`, `Input`, `Textarea`, `Password`, `Checkbox`, `Radio`,
  `RadioGroup`, `Switch`, `Select`, `List`, `Multiselect`, `Slider`, `Tabs`,
  `Tree`.
- **Feedback:** `Spinner`, `Progress`, `ProgressRing`, `Badge`, `Alert`,
  `Toast`, `NotificationCenter`, `Skeleton`, `StatusIndicator`, `Tooltip`,
  `CopyButton`, and `createToastManager()`.
- **Application:** `AppShell`, `Sidebar`, `Header`, `Footer`, `StatusBar`,
  `Modal`, `Drawer`, `CommandPalette`, `ContextMenu`, `Breadcrumbs`, `Wizard`,
  `SplitPane`, `ScreenManager`, `Accordion`, `Carousel`, `ThemeToggle`,
  `TransitionIn`.
- **Data:** `Markdown`, `Code`, `DiffViewer`, `LogViewer`, `JSONInspector`,
  `VirtualList`, `FileTree`, `StreamingText`, `OutputPanel`, `Table`.
- **Graphics:** `Sparkline`, `BarChart`, `PieChart`, `StackedBarChart`,
  `LineChart`, `Gauge`, `Heatmap`, `BrailleCanvas`, `ASCIIArt`, `Image`,
  `Gradient`, `FramebufferCanvas`, `Canvas`, `createBrailleCanvas()`, and
  `createCanvas()`.

`StreamingText` continues revealing appended signal text; replacement text
starts a new reveal.

Text fields update `required` validation as values change. `invalid` accepts a
boolean or signal and overrides `required`; `error` supplies the message.
Select dropdowns adapt to the viewport. Context menus scroll and restore focus
when closed; supply `onClose` to handle Escape. Automatic tooltips follow
hover and descendant focus and can be dismissed with Escape.

`Link` uses terminal hyperlinks where supported; `href` must be nonempty and
contain no control characters. `MarkupText` supports inline `fg`, `bg`, and
`mod` directives, such as `[Error](fg:red,mod:bold+underline)`; unsupported
directives remain literal.
Terminal escape sequences are stripped from rendered text.

Chart data can be signals; negative and non-finite segment values count as
zero. Pie charts show a legend by default and cap their cell diameter at 128;
widths below 2 or non-finite widths are rejected. Stacked bars scale to the
largest total unless `max` is supplied and list segment values below each bar
so the breakdown does not depend on color.
Canvas line coordinates and braille plot values and bounds must be finite;
line coordinates must also round to safe integers.

## Testing

```tsx
import assert from "node:assert/strict";
import { Button, getValue, h, reactive } from "hydro-tui";
import { createTestApp } from "hydro-tui/testing";

const app = await createTestApp({ width: 40, height: 8 });
const count = reactive(0);
try {
  app.mount(() => (
    <Button autoFocus onPress={() => count((getValue(count) ?? 0) + 1)}>
      Count: {app.bind(count)}
    </Button>
  ));
  await app.flush();
  await app.pressEnter();
  assert.match(app.text(), /Count: 1/);
} finally {
  await app.dispose();
}
```

The test app also provides `type()`, `click()`, `resize()`, frame capture, and
`advance()` for deterministic animation timing.

## Examples and development

```sh
npm run demo                # build and run the showcase with Bun
bun examples/counter.tsx    # run an example after building
npm run build               # compile src/ to dist/
npm run check               # build, type-check, and lint
npm test                    # build and test with Node and Bun
npm pack --dry-run          # build and inspect the publish payload
```

More examples are in [`examples/`](./examples/). The package also exports
`hydro-tui/motion`, `hydro-tui/testing`, and the JSX runtime entry points.
Development checks require Deno; the test script requires both Node.js and Bun.

## License

[MIT](./LICENSE)
