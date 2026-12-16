import { createTestApp } from "hydro-tui/testing";
// deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
import { h, reactive, getValue } from "hydro-tui";

function bench(label: string, runs: number, fn: () => void): number {
  const start = performance.now();
  for (let i = 0; i < runs; i++) fn();
  const elapsed = performance.now() - start;
  console.log(
    `${label}: ${elapsed.toFixed(1)}ms total, ${(elapsed / runs).toFixed(3)}ms/op (${runs} ops)`,
  );
  return elapsed;
}

const app = await createTestApp({ width: 80, height: 24 });
const rows = reactive(Array.from({ length: 200 }, (_, i) => `Row ${i}`));
const counter = reactive(0);

app.mount(() => (
  <box flexDirection="column" padding={1}>
    <text bold>hydro-tui benchmark</text>
    <text>counter: {app.bind(counter)}</text>
    {app.block(rows, (list) =>
      (list ?? []).slice(0, 18).map((row) => <text key={row}>{row}</text>),
    )}
  </box>
));
await app.flush();
console.log(`initial render+flush: captured ${app.text().length} chars`);
console.log(app.lines().slice(0, 4).join("\n"));

await bench("reactive signal set (no flush)", 200, () =>
  counter((getValue(counter) ?? 0) + 1),
);
await app.flush();
console.log(`counter after updates: ${getValue(counter)}`);

const captureStart = performance.now();
for (let i = 0; i < 50; i++) {
  counter(i);
  await app.flush();
}
console.log(
  `50 update+flush cycles: ${(performance.now() - captureStart).toFixed(1)}ms`,
);

bench("captureCharFrame", 50, () => {
  app.text();
});

rows(Array.from({ length: 500 }, (_, i) => `Big ${i}`));
await app.flush();
console.log(`500-item replacement rendered, frame chars: ${app.text().length}`);

await app.dispose();
console.log("benchmark done");
