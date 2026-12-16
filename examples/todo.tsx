// deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
import { createApp, h, reactive, getValue, Input, Button } from "hydro-tui";

interface Todo {
  text: string;
  done: boolean;
}

const app = await createApp({ theme: "dark" });
const todos = reactive<Todo[]>([
  { text: "Learn Hydro reactivity", done: true },
  { text: "Build a terminal UI", done: false },
  { text: "Ship hydro-tui", done: false },
]);
const draft = reactive("");

const remaining = () => (getValue(todos) ?? []).filter((t) => !t.done).length;

function toggle(index: number) {
  const next = [...(getValue(todos) ?? [])];
  const item = next[index];
  if (item) next[index] = { ...item, done: !item.done };
  todos(next);
}

function addTodo() {
  const text = (getValue(draft) ?? "").trim();
  if (!text) return;
  todos([...(getValue(todos) ?? []), { text, done: false }]);
  draft("");
}

app.mount(() => (
  <box
    flexDirection="column"
    border="rounded"
    borderColor="border"
    padding={1}
    gap={1}
    width={52}
  >
    <text bold color="primary">
      Todo
    </text>
    <box flexDirection="row" gap={1}>
      <Input
        id="draft"
        autoFocus
        placeholder="New task…"
        value={draft}
        onInput={(v: string) => draft(v)}
        onSubmit={addTodo}
      />
      <Button id="add" onPress={addTodo}>
        Add
      </Button>
    </box>
    {app.block(todos, (list) =>
      (list ?? []).map((todo, index) => (
        <box
          flexDirection="row"
          gap={1}
          focusable
          onPress={() => toggle(index)}
          paddingX={1}
        >
          <text color={todo.done ? "success" : "muted"}>
            {todo.done ? "☑" : "☐"}
          </text>
          <text color={todo.done ? "muted" : "text"}>{todo.text}</text>
        </box>
      )),
    )}
    <text color="muted">
      {app.bind(todos, () => `${remaining()} remaining`)} · Tab/Enter/click a
      row to toggle · q quits
    </text>
  </box>
));

app.keymap({ q: () => app.exit() });
process.exitCode = await app.readExit();
app.dispose();
