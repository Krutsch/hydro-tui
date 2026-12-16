import {
  createApp,
  // deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
  h,
  reactive,
  getValue,
  AppShell,
  Sidebar,
  Progress,
  Gauge,
  Sparkline,
  Table,
} from "hydro-tui";

const app = await createApp({ theme: "nord" });
const screen = reactive("overview");
const cpu = reactive(42);
const mem = reactive(68);
const load = reactive([2, 4, 3, 6, 5, 8, 7, 9, 6, 8]);

const timer = setInterval(() => {
  cpu(
    Math.max(
      5,
      Math.min(
        95,
        (getValue(cpu) ?? 42) + Math.round((Math.random() - 0.5) * 12),
      ),
    ),
  );
  mem(
    Math.max(
      10,
      Math.min(
        95,
        (getValue(mem) ?? 68) + Math.round((Math.random() - 0.5) * 8),
      ),
    ),
  );
  load([...(getValue(load) ?? []), Math.random() * 10].slice(-12));
}, 900);
app.on("exit", () => clearInterval(timer));

app.mount(() => (
  <AppShell
    title="System Overview"
    sidebar={
      <Sidebar
        items={["Overview", "Services"]}
        selected={screen}
        onSelect={(_item, i) => screen(i === 0 ? "overview" : "services")}
      />
    }
    footer={<text color="muted">q quit · live data updates every second</text>}
  >
    <box flexDirection="column" padding={1} gap={1}>
      <text bold color="primary">
        System Overview
      </text>
      <box flexDirection="row" gap={2}>
        <Gauge label="CPU" value={cpu} width={16} />
        <Gauge label="Memory" value={mem} width={16} />
      </box>
      <Progress label="Disk" value={62} width={24} />
      <box flexDirection="column">
        <text color="muted">Load average</text>
        <Sparkline data={load} width={24} color="secondary" />
      </box>
      <Table
        columns={[
          { key: "name", title: "Service" },
          { key: "status", title: "Status" },
          { key: "uptime", title: "Uptime" },
        ]}
        rows={[
          { name: "api", status: "online", uptime: "3d 4h" },
          { name: "worker", status: "online", uptime: "3d 4h" },
          { name: "cache", status: "degraded", uptime: "1d 2h" },
        ]}
      />
    </box>
  </AppShell>
));

app.keymap({ q: () => app.exit() });
process.exitCode = await app.readExit();
app.dispose();
