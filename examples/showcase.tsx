import {
  createApp,
  // deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
  h,
  reactive,
  getValue,
  AppShell,
  Sidebar,
  Header,
  Footer,
  Progress,
  Gauge,
  Sparkline,
  Spinner,
  Button,
  Modal,
  CommandPalette,
  createToastManager,
  NotificationCenter,
  Markdown,
  ScreenManager,
  Table,
  type SidebarItem,
} from "hydro-tui";

const themeMarkdown =
  "## Theme\n\nSwitch themes from the command palette (**Ctrl+K**).";

const app = await createApp({ theme: "dark" });
const screen = reactive<string>("overview");
const paletteOpen = reactive(false);
const modalOpen = reactive(false);
const cpu = reactive(42);
const mem = reactive(68);
const load = reactive([2, 4, 3, 6, 5, 8, 7, 9, 6, 8, 5, 7]);
const toasts = createToastManager();

const timer = setInterval(() => {
  cpu(
    Math.max(
      5,
      Math.min(
        95,
        (getValue(cpu) ?? 42) + Math.round((Math.random() - 0.5) * 10),
      ),
    ),
  );
  mem(
    Math.max(
      10,
      Math.min(
        95,
        (getValue(mem) ?? 68) + Math.round((Math.random() - 0.5) * 6),
      ),
    ),
  );
  load([...(getValue(load) ?? []), Math.random() * 10].slice(-14));
}, 1000);
app.on("exit", () => clearInterval(timer));

const commands = [
  { label: "Go to Overview", action: () => screen("overview") },
  { label: "Go to Activity", action: () => screen("activity") },
  { label: "Go to Settings", action: () => screen("settings") },
  { label: "Open dialog", action: () => modalOpen(true) },
  { label: "Switch to Nord theme", action: () => app.theme.set("nord") },
  { label: "Switch to Dracula theme", action: () => app.theme.set("dracula") },
  { label: "Quit", action: () => app.exit() },
];

app.mount(() => (
  <AppShell
    showBorder
    header={
      <Header
        title="hydro-tui"
        subtitle="showcase"
        right={<text color="success">● Connected</text>}
      />
    }
    sidebar={
      <Sidebar
        title="Navigation"
        items={[
          { label: "Overview", id: "overview" },
          { label: "Activity", id: "activity" },
          { label: "Settings", id: "settings" },
        ]}
        selected={screen}
        onSelect={(item: SidebarItem | string) =>
          screen(
            String(
              typeof item === "string" ? item : (item.id ?? item.label ?? ""),
            ),
          )
        }
      />
    }
    footer={
      <Footer
        hints={["↑↓ navigate", "Enter select", "Ctrl+K commands", "q quit"]}
      />
    }
  >
    <box flexDirection="column" padding={1} gap={1} flexGrow={1}>
      <ScreenManager
        screen={screen}
        screens={{
          overview: (
            <box flexDirection="column" gap={1}>
              <text bold color="primary">
                System Overview
              </text>
              <box flexDirection="row" gap={2}>
                <Gauge label="CPU" value={cpu} width={16} />
                <Gauge label="Memory" value={mem} width={16} />
              </box>
              <box flexDirection="column">
                <text color="muted">Load</text>
                <Sparkline data={load} width={24} />
              </box>
              <Table
                columns={[
                  { key: "name", title: "Service" },
                  { key: "status", title: "Status" },
                ]}
                rows={[
                  { name: "api", status: "online" },
                  { name: "worker", status: "online" },
                  { name: "cache", status: "degraded" },
                ]}
              />
            </box>
          ),
          activity: (
            <box flexDirection="column" gap={1}>
              <text bold color="primary">
                Recent Activity
              </text>
              <text>
                <span color="success">✔</span> Dependencies installed
              </text>
              <text>
                <span color="success">✔</span> TypeScript compiled
              </text>
              <Spinner label="Generating assets…" />
              <Progress value={62} width={28} />
            </box>
          ),
          settings: (
            <box flexDirection="column" gap={1}>
              <text bold color="secondary">
                Settings
              </text>
              <Markdown content={themeMarkdown} />
              <box flexDirection="row" gap={1}>
                <Button id="open-modal" onPress={() => modalOpen(true)}>
                  Open dialog
                </Button>
                <Button
                  id="toast"
                  onPress={() =>
                    toasts.notify({
                      message: "Settings saved",
                      variant: "success",
                    })
                  }
                >
                  Save (toast)
                </Button>
              </box>
            </box>
          ),
        }}
      />
    </box>
    <Modal visible={modalOpen} title="Confirm" onClose={() => modalOpen(false)}>
      <text>Modal dialogs animate in and out with presence transitions.</text>
      <box flexDirection="row" gap={1}>
        <Button
          id="modal-ok"
          autoFocus
          onPress={() => {
            modalOpen(false);
            toasts.notify({ message: "Confirmed", variant: "success" });
          }}
        >
          OK
        </Button>
        <Button id="modal-cancel" onPress={() => modalOpen(false)}>
          Cancel
        </Button>
      </box>
    </Modal>
    <CommandPalette
      visible={paletteOpen}
      commands={commands}
      onClose={() => paletteOpen(false)}
    />
    <NotificationCenter manager={toasts} />
  </AppShell>
));

app.keymap({
  q: () => app.exit(),
  "ctrl+k": () => paletteOpen((v: boolean | undefined) => !v),
});
process.exitCode = await app.readExit();
app.dispose();
