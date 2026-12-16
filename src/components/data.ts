import { getValue } from "hydro-js/renderer";
import { h } from "../jsx.js";
import type { Child, Component, ReadableSignal, LooseProps } from "../types.js";
import {
  childArgs,
  clamp,
  getApp,
  isSignalLike,
  padEndVisible,
  splitGraphemes,
  stripUndefined,
  tryWriteSignal,
} from "./helpers.js";
import { registerComponent } from "./registry.js";

type InlineSpan = {
  text: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
};

function parseInlineMarkdown(line: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line))) {
    if (match.index > last) spans.push({ text: line.slice(last, match.index) });
    const token = match[0];
    if (token.startsWith("**"))
      spans.push({ text: token.slice(2, -2), bold: true });
    else if (token.startsWith("*"))
      spans.push({ text: token.slice(1, -1), italic: true });
    else if (token.startsWith("`"))
      spans.push({ text: token.slice(1, -1), color: "warning" });
    else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      spans.push({
        text: link ? link[1]! : token,
        color: "primary",
        underline: true,
      });
    }
    last = match.index + token.length;
  }
  if (last < line.length) spans.push({ text: line.slice(last) });
  return spans.length > 0 ? spans : [{ text: line }];
}

function renderInlineLine(
  line: string,
  baseStyle: Record<string, unknown> = {},
) {
  return h(
    "text",
    baseStyle,
    ...parseInlineMarkdown(line).map((span) =>
      h(
        "span",
        stripUndefined({
          color: span.color,
          bold: span.bold,
          italic: span.italic,
          underline: span.underline,
        }),
        span.text,
      ),
    ),
  );
}

function renderMarkdownNodes(source: string): Child[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const nodes: Child[] = [];
  let inCode = false;
  let codeLanguage = "";
  let codeLines: string[] = [];
  const flushCode = () => {
    if (codeLines.length === 0 && !inCode) return;
    nodes.push(
      h(
        "box",
        {
          flexDirection: "column",
          border: "rounded",
          borderColor: "border",
          paddingX: 1,
        },
        ...(codeLanguage ? [h("text", { color: "muted" }, codeLanguage)] : []),
        ...codeLines.map((line) =>
          h("text", { color: "success" }, line === "" ? " " : line),
        ),
      ),
    );
    codeLines = [];
    codeLanguage = "";
  };
  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      if (inCode) {
        flushCode();
        inCode = false;
        codeLanguage = "";
      } else {
        inCode = true;
        codeLanguage = line.trim().slice(3).trim();
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }
    if (line.trim() === "") {
      if (
        nodes.length > 0 &&
        (nodes.at(-1) as { tag?: string } | undefined)?.tag !== "spacer-line"
      )
        nodes.push(h("box", { height: 1 }));
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      nodes.push(
        renderInlineLine(heading[2] ?? "", {
          bold: true,
          color: level <= 1 ? "primary" : level === 2 ? "secondary" : "text",
        }),
      );
      continue;
    }
    if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
      nodes.push(h("text", { color: "border" }, "─".repeat(40)));
      continue;
    }
    const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(line);
    if (bullet) {
      const indent = " ".repeat(bullet[1]!.length);
      nodes.push(
        h(
          "box",
          { flexDirection: "row", gap: 1 },
          h("text", { color: "primary" }, `${indent}•`),
          renderInlineLine(bullet[2] ?? ""),
        ),
      );
      continue;
    }
    const numbered = /^(\s*)(\d+)\.\s+(.*)$/.exec(line);
    if (numbered) {
      nodes.push(
        h(
          "box",
          { flexDirection: "row", gap: 1 },
          h(
            "text",
            { color: "primary" },
            `${numbered[1] ?? ""}${numbered[2]}.`,
          ),
          renderInlineLine(numbered[3] ?? ""),
        ),
      );
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      nodes.push(
        h(
          "box",
          { flexDirection: "row", gap: 1 },
          h("text", { color: "border" }, "│"),
          renderInlineLine(quote[1] ?? "", { color: "muted", italic: true }),
        ),
      );
      continue;
    }
    nodes.push(renderInlineLine(line));
  }
  if (inCode) flushCode();
  return nodes;
}

export interface MarkdownProps extends LooseProps {
  children?: Child | Child[];
  content?: string | ReadableSignal<string>;
  source?: string | ReadableSignal<string>;
  text?: string;
}

/** Lightweight terminal Markdown renderer with headings, lists, code blocks and inline spans. */
export const Markdown: Component<MarkdownProps> = (props) => {
  const app = getApp();
  const { children, content, source, text, ...rest } = props;
  let value = content ?? source ?? text;
  if (value === undefined) {
    const parts = childArgs(children).filter(
      (child) => typeof child === "string" || typeof child === "number",
    );
    value = parts.join("");
  }
  if (isSignalLike<string>(value)) {
    return h(
      "box",
      { flexDirection: "column", ...rest },
      app.block(value, (current) =>
        h(
          "box",
          { flexDirection: "column" },
          ...renderMarkdownNodes(String(current ?? "")),
        ),
      ),
    );
  }
  return h(
    "box",
    { flexDirection: "column", ...rest },
    ...renderMarkdownNodes(String(value ?? "")),
  );
};

const KEYWORDS = new Set([
  "const",
  "let",
  "var",
  "function",
  "return",
  "if",
  "else",
  "for",
  "while",
  "switch",
  "case",
  "break",
  "continue",
  "import",
  "export",
  "from",
  "default",
  "class",
  "extends",
  "new",
  "this",
  "super",
  "async",
  "await",
  "try",
  "catch",
  "finally",
  "throw",
  "typeof",
  "instanceof",
  "in",
  "of",
  "true",
  "false",
  "null",
  "undefined",
  "interface",
  "type",
  "enum",
  "public",
  "private",
  "protected",
  "readonly",
  "static",
  "void",
]);

function tokenizeCodeLine(
  line: string,
): { text: string; color?: string; bold?: boolean }[] {
  const tokens: { text: string; color?: string; bold?: boolean }[] = [];
  const pattern =
    /(\/\/.*$|#.*$|\/\*.*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line))) {
    if (match.index > last)
      tokens.push({ text: line.slice(last, match.index) });
    const token = match[0];
    if (
      token.startsWith("//") ||
      token.startsWith("#") ||
      token.startsWith("/*")
    )
      tokens.push({ text: token, color: "muted", bold: false });
    else if (/^["'`]/.test(token))
      tokens.push({ text: token, color: "success" });
    else if (/^\d/.test(token)) tokens.push({ text: token, color: "warning" });
    else if (KEYWORDS.has(token))
      tokens.push({ text: token, color: "secondary", bold: true });
    else tokens.push({ text: token, color: "text" });
    last = match.index + token.length;
  }
  if (last < line.length) tokens.push({ text: line.slice(last) });
  return tokens.length > 0 ? tokens : [{ text: line }];
}

export interface CodeProps extends LooseProps {
  code?: string | ReadableSignal<string>;
  content?: string | ReadableSignal<string>;
  children?: Child | Child[];
  language?: string;
  filetype?: string;
  lineNumbers?: boolean;
  showLineNumbers?: boolean;
  highlightLine?: number;
  startLine?: number;
}

/** Syntax-highlighted code viewer with line numbers. */
export const Code: Component<CodeProps> = (props) => {
  const app = getApp();
  const {
    code,
    content,
    children,
    language,
    filetype,
    lineNumbers = true,
    showLineNumbers,
    highlightLine,
    startLine = 1,
    ...rest
  } = props;
  const numbers = showLineNumbers ?? lineNumbers;
  let value = code ?? content;
  if (value === undefined)
    value = childArgs(children)
      .map((child) => (typeof child === "string" ? child : ""))
      .join("");
  const renderCode = (text: string) => {
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    return h(
      "box",
      { flexDirection: "column" },
      ...((language ?? filetype)
        ? [h("text", { color: "muted" }, language ?? filetype ?? "")]
        : []),
      ...lines.map((line, index) => {
        const lineNumber = index + startLine;
        const highlighted =
          highlightLine !== undefined && highlightLine === index;
        return h(
          "box",
          {
            flexDirection: "row",
            gap: 1,
            ...(highlighted ? { backgroundColor: "surfaceHover" } : {}),
          },
          ...(numbers
            ? [
                h(
                  "text",
                  { color: "muted" },
                  padEndVisible(
                    String(lineNumber),
                    String(lines.length + startLine - 1).length,
                  ),
                ),
              ]
            : []),
          h(
            "text",
            null,
            ...tokenizeCodeLine(line).map((token) =>
              h(
                "span",
                stripUndefined({
                  color: token.color,
                  bold: token.bold,
                }),
                token.text === "" ? " " : token.text,
              ),
            ),
          ),
        );
      }),
    );
  };
  if (isSignalLike<string>(value)) {
    return h(
      "box",
      { flexDirection: "column", ...rest },
      app.block(value, (current) => renderCode(String(current ?? ""))),
    );
  }
  return h(
    "box",
    { flexDirection: "column", ...rest },
    renderCode(String(value ?? "")),
  );
};

export interface DiffViewerProps extends LooseProps {
  diff?: string | ReadableSignal<string>;
  patch?: string | ReadableSignal<string>;
  children?: Child | Child[];
  showLineNumbers?: boolean;
}

/** Unified diff viewer with semantic colors for additions, removals and hunks. */
export const DiffViewer: Component<DiffViewerProps> = (props) => {
  const app = getApp();
  const { diff, patch, children, showLineNumbers, ...rest } = props;
  let value = diff ?? patch;
  if (value === undefined)
    value = childArgs(children)
      .map((child) => (typeof child === "string" ? child : ""))
      .join("");
  const renderDiff = (text: string) => {
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    return h(
      "box",
      { flexDirection: "column" },
      ...lines.map((line, index) => {
        const color =
          line.startsWith("+") && !line.startsWith("+++")
            ? "success"
            : line.startsWith("-") && !line.startsWith("---")
              ? "error"
              : line.startsWith("@@")
                ? "info"
                : line.startsWith("diff ") ||
                    line.startsWith("index ") ||
                    line.startsWith("+++") ||
                    line.startsWith("---")
                  ? "primary"
                  : "muted";
        const background =
          line.startsWith("+") && !line.startsWith("+++")
            ? "surface"
            : line.startsWith("-") && !line.startsWith("---")
              ? "surface"
              : undefined;
        return h(
          "box",
          { flexDirection: "row", gap: showLineNumbers ? 1 : 0 },
          ...(showLineNumbers
            ? [h("text", { color: "muted" }, String(index + 1))]
            : []),
          h(
            "text",
            { color, ...(background ? { backgroundColor: background } : {}) },
            line === "" ? " " : line,
          ),
        );
      }),
    );
  };
  if (isSignalLike<string>(value)) {
    return h(
      "box",
      { flexDirection: "column", ...rest },
      app.block(value, (current) => renderDiff(String(current ?? ""))),
    );
  }
  return h(
    "box",
    { flexDirection: "column", ...rest },
    renderDiff(String(value ?? "")),
  );
};

export interface LogEntry {
  level?: string;
  message?: string;
  text?: string;
  timestamp?: string | number;
  source?: string;
}

export interface LogViewerProps extends LooseProps {
  logs?: (LogEntry | string)[] | ReadableSignal<(LogEntry | string)[]>;
  entries?: (LogEntry | string)[] | ReadableSignal<(LogEntry | string)[]>;
  lines?: string[] | ReadableSignal<string[]>;
  height?: number;
  maxHeight?: number;
  showTimestamps?: boolean;
  showLevels?: boolean;
  follow?: boolean;
  tail?: number;
}

const LOG_COLORS: Record<string, string> = {
  debug: "muted",
  info: "info",
  log: "text",
  warn: "warning",
  warning: "warning",
  error: "error",
  fatal: "error",
  success: "success",
  trace: "muted",
};

/** Colored, scrollable log output. */
export const LogViewer: Component<LogViewerProps> = (props) => {
  const app = getApp();
  const {
    logs,
    entries,
    lines,
    height = 10,
    maxHeight,
    showTimestamps = true,
    showLevels = true,
    follow = true,
    tail,
    ...rest
  } = props;
  const source = logs ?? entries ?? lines ?? [];
  const renderEntries = (items: (LogEntry | string)[]) => {
    const bounded = tail !== undefined ? items.slice(-tail) : items;
    const visible =
      follow && bounded.length > height ? bounded.slice(-height) : bounded;
    return h(
      "box",
      { flexDirection: "column" },
      ...visible.map((item) => {
        if (typeof item === "string") return h("text", null, item);
        const level = (item.level ?? "info").toLowerCase();
        const color = LOG_COLORS[level] ?? "text";
        return h(
          "box",
          { flexDirection: "row", gap: 1 },
          ...(showTimestamps && item.timestamp !== undefined
            ? [h("text", { color: "muted" }, String(item.timestamp))]
            : []),
          ...(showLevels
            ? [
                h(
                  "text",
                  { color },
                  (item.level ?? "INFO").toUpperCase().padEnd(5),
                ),
              ]
            : []),
          h(
            "text",
            { color: level === "error" ? "error" : "text" },
            item.message ?? item.text ?? "",
          ),
        );
      }),
    );
  };
  return h(
    "box",
    { flexDirection: "column", height, maxHeight, ...rest },
    isSignalLike(source)
      ? app.block(source as ReadableSignal<(LogEntry | string)[]>, (items) =>
          renderEntries(items ?? []),
        )
      : renderEntries(source as (LogEntry | string)[]),
  );
};

function renderJsonLines(data: unknown): Child[] {
  let text: string;
  try {
    text =
      typeof data === "string"
        ? data
        : (JSON.stringify(data, null, 2) ?? String(data));
  } catch {
    text = String(data);
  }
  return text.split("\n").map((line) => {
    const tokens: { text: string; color?: string; bold?: boolean }[] = [];
    const indentMatch = /^(\s*)/.exec(line);
    const indent = indentMatch?.[1] ?? "";
    if (indent) tokens.push({ text: indent });
    const rest = line.slice(indent.length);
    const kv = /^("(?:\\.|[^"\\])*")(\s*:\s*)(.*)$/.exec(rest);
    if (kv) {
      tokens.push({ text: kv[1]!, color: "primary", bold: true });
      tokens.push({ text: kv[2]! });
      const value = kv[3]!;
      const comma = value.endsWith(",") ? "," : "";
      const bare = comma ? value.slice(0, -1) : value;
      if (bare.startsWith('"')) tokens.push({ text: bare, color: "success" });
      else if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(bare))
        tokens.push({ text: bare, color: "warning" });
      else if (bare === "true" || bare === "false")
        tokens.push({ text: bare, color: "secondary" });
      else if (bare === "null") tokens.push({ text: bare, color: "muted" });
      else if (/^[\[\]{}],?$/.test(value))
        tokens.push({ text: value, color: "muted" });
      else tokens.push({ text: value, color: "text" });
      if (comma) tokens.push({ text: comma, color: "muted" });
    } else if (rest.trim()) {
      const value = rest.trimEnd();
      const comma = value.endsWith(",") ? "," : "";
      const bare = comma ? value.slice(0, -1) : value;
      const tail = rest.slice(value.length);
      if (bare.startsWith('"')) tokens.push({ text: bare, color: "success" });
      else if (/^-?\d+(?:\.\d+)?$/.test(bare))
        tokens.push({ text: bare, color: "warning" });
      else if (bare === "true" || bare === "false")
        tokens.push({ text: bare, color: "secondary" });
      else if (bare === "null") tokens.push({ text: bare, color: "muted" });
      else tokens.push({ text: bare, color: "muted" });
      if (comma) tokens.push({ text: comma, color: "muted" });
      if (tail) tokens.push({ text: tail, color: "muted" });
    } else if (!rest.trim()) {
      tokens.push({ text: rest });
    }
    return h(
      "text",
      null,
      ...tokens.map((token) =>
        h(
          "span",
          stripUndefined({ color: token.color, bold: token.bold }),
          token.text || " ",
        ),
      ),
    );
  });
}

export interface JSONInspectorProps extends LooseProps {
  data?: unknown | ReadableSignal<unknown>;
  value?: unknown | ReadableSignal<unknown>;
  children?: Child | Child[];
}

/** Pretty-printed, syntax-colored JSON/object inspector. */
export const JSONInspector: Component<JSONInspectorProps> = (props) => {
  const app = getApp();
  const { data, value, children: _children, ...rest } = props;
  const source = data !== undefined ? data : value;
  if (isSignalLike(source)) {
    return h(
      "box",
      { flexDirection: "column", ...rest },
      app.block(source, (current) =>
        h("box", { flexDirection: "column" }, ...renderJsonLines(current)),
      ),
    );
  }
  return h(
    "box",
    { flexDirection: "column", ...rest },
    ...renderJsonLines(source ?? {}),
  );
};

export interface VirtualListProps extends LooseProps {
  items?: unknown[] | ReadableSignal<unknown[]>;
  height?: number;
  itemHeight?: number;
  renderItem?: (item: unknown, index: number) => Child | Child[];
  children?: Child | Child[];
  offset?: number | ReadableSignal<number>;
  onOffsetChange?: (offset: number) => void;
  onSelect?: (item: unknown, index: number) => void;
  selectedIndex?: number;
  overscan?: number;
  autoFocus?: boolean;
  id?: string;
  order?: number;
}

/** Windowed list renderer that only mounts the visible slice of large data sets. */
export const VirtualList: Component<VirtualListProps> = (props) => {
  const app = getApp();
  const {
    items = [],
    height = 10,
    itemHeight = 1,
    renderItem,
    offset = 0,
    onOffsetChange,
    onSelect,
    selectedIndex,
    overscan = 1,
    ...rest
  } = props;
  const listSource = isSignalLike(items) ? items : app.reactive(items);
  const controlledOffset = isSignalLike(offset);
  const localOffset = app.reactive(
    controlledOffset
      ? Number(getValue(offset as ReadableSignal<number>)) || 0
      : Number(offset) || 0,
  );
  const offsetSource = controlledOffset
    ? (offset as ReadableSignal<number>)
    : localOffset;
  const visibleCount = Math.max(
    1,
    Math.floor(height / Math.max(1, itemHeight)),
  );
  const maxOffsetFor = (list: unknown[]) =>
    Math.max(0, list.length - visibleCount);
  const setOffset = (next: number, max: number) => {
    const clamped = clamp(next, 0, max);
    if (controlledOffset) {
      try {
        tryWriteSignal(offsetSource, clamped);
      } catch {
        /* derived */
      }
    } else localOffset(clamped);
    onOffsetChange?.(clamped);
  };
  return h(
    "box",
    {
      flexDirection: "column",
      height,
      overflow: "hidden",
      focusable: true,
      onKeyDown: (event: { name?: string; preventDefault?: () => void }) => {
        const list = getValue(listSource) ?? [];
        const current = Number(getValue(offsetSource)) || 0;
        const max = maxOffsetFor(list);
        if (event.name === "up") {
          event.preventDefault?.();
          setOffset(current - 1, max);
        } else if (event.name === "down") {
          event.preventDefault?.();
          setOffset(current + 1, max);
        } else if (event.name === "pageup") {
          event.preventDefault?.();
          setOffset(current - visibleCount, max);
        } else if (event.name === "pagedown") {
          event.preventDefault?.();
          setOffset(current + visibleCount, max);
        } else if (event.name === "home") {
          event.preventDefault?.();
          setOffset(0, max);
        } else if (event.name === "end") {
          event.preventDefault?.();
          setOffset(max, max);
        }
      },
      ...rest,
    },
    app.block(listSource, (listValue) => {
      const list = listValue ?? [];
      const max = maxOffsetFor(list);
      return app.block(offsetSource, (offsetValue) => {
        const start = clamp(Number(offsetValue) || 0, 0, max);
        const end = Math.min(list.length, start + visibleCount + overscan);
        const rows: Child[] = [];
        for (let index = start; index < end; index++) {
          const item = list[index];
          if (item === undefined) continue;
          const rendered = renderItem ? renderItem(item, index) : String(item);
          rows.push(
            h(
              "box",
              {
                flexDirection: "column",
                ...(itemHeight > 1 ? { height: itemHeight } : {}),
                ...(onSelect
                  ? { focusable: true, onPress: () => onSelect(item, index) }
                  : {}),
                ...(selectedIndex === index
                  ? { backgroundColor: "surfaceHover" }
                  : {}),
              },
              ...childArgs(rendered as Child | Child[]),
            ),
          );
        }
        return h("box", { flexDirection: "column" }, ...rows);
      });
    }),
  );
};

export interface FileNode {
  name?: string;
  label?: string;
  path?: string;
  children?: FileNode[];
  type?: "file" | "directory" | "dir";
  expanded?: boolean;
}

export interface FileTreeProps extends LooseProps {
  files?: FileNode[];
  data?: FileNode[];
  nodes?: FileNode[];
  onSelect?: (node: FileNode) => void;
  selected?: string;
  id?: string;
  order?: number;
}

const FILE_ICONS: Record<string, string> = {
  ts: "",
  tsx: "",
  js: "",
  jsx: "",
  json: "",
  md: "",
  css: "",
  html: "",
  py: "",
  rs: "",
  go: "",
  sh: "",
  txt: "",
};

function fileIcon(name: string, isDir: boolean): string {
  if (isDir) return "▸";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return FILE_ICONS[ext] ?? "·";
}

/** Hierarchical file explorer built on the Tree primitive. */
export const FileTree: Component<FileTreeProps> = (props) => {
  const app = getApp();
  const { files, data, nodes, onSelect, selected, ...rest } = props;
  const roots = files ?? data ?? nodes ?? [];
  const key = app.reactive(0);
  const expanded = app.reactive<Set<string>>(new Set());
  const renderLevel = (
    list: FileNode[],
    depth: number,
    prefix: string,
  ): Child[] => {
    const rows: Child[] = [];
    list.forEach((file, _index) => {
      const name = file.name ?? file.label ?? file.path ?? "(unnamed)";
      const path = file.path ?? `${prefix}/${name}`;
      const hasChildren = Boolean(file.children && file.children.length > 0);
      const isDir =
        hasChildren || file.type === "directory" || file.type === "dir";
      const open = (getValue(expanded) ?? new Set()).has(path);
      rows.push(
        h(
          "box",
          {
            flexDirection: "row",
            gap: 1,
            focusable: true,
            onPress: () => {
              if (hasChildren) {
                const next = new Set(getValue(expanded) ?? new Set());
                if (next.has(path)) next.delete(path);
                else next.add(path);
                expanded(next);
              }
              onSelect?.(file);
            },
          },
          h(
            "text",
            { color: isDir ? "primary" : "muted" },
            `${" ".repeat(depth * 2)}${isDir ? (open && hasChildren ? "▾" : "▸") : fileIcon(name, false)}`,
          ),
          h(
            "text",
            {
              color: selected === path ? "primary" : isDir ? "text" : "muted",
              bold: selected === path,
            },
            name,
          ),
        ),
      );
      if (hasChildren && open)
        rows.push(...renderLevel(file.children!, depth + 1, path));
    });
    return rows;
  };
  void key;
  return h(
    "box",
    { flexDirection: "column", ...rest },
    app.block(expanded, () => renderLevel(roots, 0, "root")),
  );
};

export interface StreamingTextProps extends LooseProps {
  text?: string | ReadableSignal<string>;
  children?: Child | Child[];
  speed?: number;
  cursor?: string;
  showCursor?: boolean;
  animate?: boolean;
  color?: string;
  onComplete?: () => void;
  id?: string;
  order?: number;
}

/** Typewriter-style text that streams characters over the motion clock. */
export const StreamingText: Component<StreamingTextProps> = (props) => {
  const app = getApp();
  const {
    text,
    children,
    speed = 40,
    cursor = "▌",
    showCursor = true,
    animate = true,
    color,
    onComplete,
    ...rest
  } = props;
  let sourceText = text;
  if (sourceText === undefined)
    sourceText = childArgs(children)
      .map((child) => (typeof child === "string" ? child : ""))
      .join("");
  let full = isSignalLike<string>(sourceText)
    ? String(getValue(sourceText) ?? "")
    : String(sourceText ?? "");
  let graphemes = splitGraphemes(full);
  const count = app.reactive(animate ? 0 : graphemes.length);
  const done = app.reactive(!animate || graphemes.length === 0);
  let animation: { cancel(): void } | undefined;
  let mounted = false;
  const start = () => {
    const from = Number(getValue(count) ?? 0);
    const length = graphemes.length;
    if (!mounted || !animate || from >= length) return;
    done(false);
    const duration = Math.max(
      1,
      ((length - from) / Math.max(0.001, speed)) * 1000,
    );
    const state = { count: from };
    animation = app.motion.animate(
      state,
      { count: length },
      {
        duration,
        easing: "linear",
        onUpdate: () => {
          const next = Math.min(length, Math.floor(state.count + 0.0001));
          if (getValue(count) !== next) count(next);
        },
        onComplete: () => {
          if (!getValue(done)) {
            done(true);
            onComplete?.();
          }
        },
      },
    );
  };
  const updateText = (next: string) => {
    if (next === full) return;
    animation?.cancel();
    animation = undefined;
    const append = next.startsWith(full);
    full = next;
    graphemes = splitGraphemes(full);
    const shown =
      animate && append
        ? Math.min(Number(getValue(count) ?? 0), graphemes.length)
        : animate
          ? 0
          : graphemes.length;
    count(shown);
    done(!animate || shown >= graphemes.length);
    start();
  };
  const ref = (node: unknown) => {
    mounted = Boolean(node);
    if (mounted) start();
    else {
      animation?.cancel();
      animation = undefined;
    }
  };
  if (isSignalLike<string>(sourceText)) {
    // Stream the current signal value grapheme-by-grapheme via nested blocks.
    return h(
      "box",
      { flexDirection: "row", ref, ...rest },
      app.block(sourceText as ReadableSignal<string>, (value) => {
        updateText(String(value ?? ""));
        const parts = graphemes;
        return h(
          "box",
          { flexDirection: "row" },
          app.block(count, (shown) =>
            h("text", { color }, parts.slice(0, Number(shown) || 0).join("")),
          ),
          ...(showCursor
            ? [
                h(
                  "text",
                  { color: "primary" },
                  app.bind(done, (finished) => (finished ? "" : cursor)),
                ),
              ]
            : []),
        );
      }),
    );
  }
  return h(
    "box",
    { flexDirection: "row", ref, ...rest },
    h(
      "text",
      { color },
      app.bind(count, (value) =>
        graphemes.slice(0, Number(value) || 0).join(""),
      ),
    ),
    ...(showCursor
      ? [
          h(
            "text",
            { color: "primary" },
            app.bind(done, (finished) => (finished ? "" : cursor)),
          ),
        ]
      : []),
  );
};

export interface OutputPanelProps extends LooseProps {
  title?: string;
  output?: string | string[] | ReadableSignal<string | string[]>;
  lines?: (LogEntry | string)[] | ReadableSignal<(LogEntry | string)[]>;
  height?: number;
  borderColor?: string;
}

/** Bordered terminal output / build log panel. */
export const OutputPanel: Component<OutputPanelProps> = (props) => {
  const app = getApp();
  const {
    title,
    output,
    lines,
    height = 10,
    borderColor = "border",
    ...rest
  } = props;
  const body =
    output !== undefined
      ? h(LogViewer, {
          logs: isSignalLike(output)
            ? app.bind(output as ReadableSignal<string | string[]>, (value) =>
                Array.isArray(value) ? value : String(value ?? "").split("\n"),
              )
            : Array.isArray(output)
              ? output
              : String(output ?? "").split("\n"),
          showTimestamps: false,
          showLevels: false,
          height: Math.max(1, height - (title ? 3 : 2)),
        })
      : h(LogViewer, {
          entries: lines,
          height: Math.max(1, height - (title ? 3 : 2)),
        });
  return h(
    "box",
    {
      flexDirection: "column",
      height,
      border: "rounded",
      borderColor,
      ...rest,
    },
    ...(title ? [h("text", { bold: true, color: "primary" }, title)] : []),
    body,
  );
};

export interface TableColumn {
  key?: string;
  field?: string;
  title?: string;
  header?: string;
  label?: string;
  width?: number;
  flexGrow?: number;
  align?: "left" | "right" | "center";
  render?: (value: unknown, row: unknown) => string | Child;
  /** When true, clicking the header sorts by this column (click again flips). */
  sortable?: boolean;
  /**
   * Responsive priority: columns with priority 0 are hidden when the
   * terminal width drops below the table's `collapseBelow` breakpoint.
   * Columns without a priority are always shown.
   */
  priority?: number;
}

export interface TableProps extends LooseProps {
  columns?: TableColumn[];
  rows?: unknown[] | ReadableSignal<unknown[]>;
  data?: unknown[] | ReadableSignal<unknown[]>;
  header?: boolean;
  showHeader?: boolean;
  onRowPress?: (row: unknown, index: number) => void;
  selectedIndex?: number;
  emptyText?: string;
  /** Visible data-row count; enables keyboard scrolling of large row sets. */
  height?: number;
  /** Terminal width below which priority-0 columns are hidden. */
  collapseBelow?: number;
  id?: string;
  order?: number;
}

type TableSort = { key: string; direction: 1 | -1 } | undefined;

function tableCellValue(
  allColumns: TableColumn[],
  column: TableColumn,
  row: unknown,
): unknown {
  const key = column.field ?? column.key ?? "";
  if (row && typeof row === "object" && !Array.isArray(row))
    return key ? (row as Record<string, unknown>)[key] : undefined;
  if (Array.isArray(row)) return row[allColumns.indexOf(column)];
  return row && key && typeof row === "object"
    ? (row as Record<string, unknown>)[key]
    : undefined;
}

function compareCellValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return 1;
  if (b === undefined || b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

/** Structured data table with headers, alignment, sorting and row selection. */
export const Table: Component<TableProps> = (props) => {
  const app = getApp();
  const {
    columns = [],
    rows,
    data,
    header = true,
    showHeader,
    onRowPress,
    selectedIndex,
    emptyText = "No data",
    height,
    collapseBelow,
    id,
    order,
    ...rest
  } = props;
  const source = rows ?? data ?? [];
  const displayHeader = showHeader ?? header;
  const sortSignal = app.reactive<TableSort>(undefined);
  const offsetSignal = app.reactive(0);
  const visibleRowCount =
    height !== undefined ? Math.max(1, Math.floor(height)) : undefined;

  const currentList = (): unknown[] => {
    const list = isSignalLike(source)
      ? ((getValue(source as ReadableSignal<unknown[]>) ?? []) as unknown[])
      : (source as unknown[]);
    return Array.isArray(list) ? list : [];
  };

  const toggleSort = (column: TableColumn) => {
    const key = column.field ?? column.key ?? "";
    if (!key) return;
    const current = getValue(sortSignal);
    sortSignal(
      current && current.key === key
        ? { key, direction: current.direction === 1 ? -1 : 1 }
        : { key, direction: 1 },
    );
  };

  const renderTable = (list: unknown[], visibleColumns: TableColumn[]) => {
    if (list.length === 0) return h("text", { color: "muted" }, emptyText);

    const cellContent = (
      column: TableColumn,
      values: unknown[],
      row?: unknown,
      isHeader = false,
    ) => {
      if (isHeader) {
        const base =
          column.title ?? column.header ?? column.label ?? column.key ?? "";
        return h(
          "text",
          { bold: true, color: "primary" },
          app.bind(sortSignal, (sort) =>
            sort && (column.field ?? column.key) === sort.key
              ? `${base} ${sort.direction === 1 ? "↑" : "↓"}`
              : base,
          ),
        );
      }
      const rawValue = tableCellValue(columns, column, row ?? values);
      return typeof column.render === "function"
        ? column.render(rawValue, row)
        : h(
            "text",
            null,
            rawValue === undefined || rawValue === null ? "" : String(rawValue),
          );
    };

    const colNodes = (
      values: unknown[],
      row?: unknown,
      _rowIndex?: number,
      isHeader = false,
    ) =>
      visibleColumns.map((column) => {
        const content = cellContent(column, values, row, isHeader);
        const align = column.align ?? "left";
        return h(
          "box",
          {
            flexGrow: column.flexGrow ?? 1,
            flexBasis: 0,
            ...(column.width !== undefined
              ? { width: column.width, flexGrow: 0 }
              : {}),
            alignItems:
              align === "right"
                ? "flex-end"
                : align === "center"
                  ? "center"
                  : "flex-start",
            ...(isHeader && column.sortable
              ? {
                  focusable: true,
                  onPress: () => toggleSort(column),
                }
              : {}),
          },
          typeof content === "string" ? h("text", null, content) : content,
        );
      });

    // Rows live in the sort block; the bordered header is built once per
    // renderTable call so sorting never replaces (and ghosts) it.
    const rowsBlock = app.block(sortSignal, () => {
      const sort = getValue(sortSignal);
      const sortColumn = sort
        ? visibleColumns.find((c) => (c.field ?? c.key ?? "") === sort.key)
        : undefined;
      const sorted = sortColumn
        ? list.toSorted((a, b) => {
            const cmp = compareCellValues(
              tableCellValue(columns, sortColumn, a),
              tableCellValue(columns, sortColumn, b),
            );
            return sort?.direction === 1 ? cmp : -cmp;
          })
        : list;
      const start =
        visibleRowCount === undefined
          ? 0
          : clamp(
              Number(getValue(offsetSignal)) || 0,
              0,
              Math.max(0, sorted.length - visibleRowCount),
            );
      const windowed = sorted.slice(
        start,
        visibleRowCount === undefined ? undefined : start + visibleRowCount,
      );
      return h(
        "box",
        { flexDirection: "column", flexShrink: 0 },
        ...windowed.map((row, windowIndex) => {
          const index = start + windowIndex;
          return h(
            "box",
            {
              flexDirection: "row",
              gap: 1,
              paddingX: 1,
              flexShrink: 0,
              ...(selectedIndex === index
                ? { backgroundColor: "surfaceHover" }
                : {}),
              ...(onRowPress
                ? { focusable: true, onPress: () => onRowPress(row, index) }
                : {}),
            },
            ...colNodes(Array.isArray(row) ? row : [], row, index),
          );
        }),
      );
    });

    return h(
      "box",
      { flexDirection: "column", flexShrink: 0 },
      ...(displayHeader
        ? [
            h(
              "box",
              {
                flexDirection: "row",
                gap: 1,
                border: "single",
                borderColor: "border",
                paddingX: 1,
                flexShrink: 0,
              },
              ...colNodes([], undefined, undefined, true),
            ),
          ]
        : []),
      rowsBlock,
    );
  };

  const columnsForWidth = (width: number): TableColumn[] =>
    collapseBelow === undefined || width >= collapseBelow
      ? columns
      : columns.filter((c) => c.priority !== 0);

  const renderWithSort = (list: unknown[], width: number) =>
    renderTable(list, columnsForWidth(width));

  const renderForWidth = (list: unknown[], width: number) =>
    height !== undefined
      ? app.block(offsetSignal, () => renderWithSort(list, width))
      : renderWithSort(list, width);

  const renderForRows = (width: number) =>
    isSignalLike(source)
      ? app.block(source as ReadableSignal<unknown[]>, (list) =>
          renderForWidth(list ?? [], width),
        )
      : renderForWidth(source as unknown[], width);

  const containerProps: Record<string, unknown> = {
    flexDirection: "column",
    ...(height !== undefined
      ? {
          height: height + (displayHeader ? 3 : 0),
          overflow: "hidden",
          focusable: true,
          onKeyDown: (event: {
            name?: string;
            preventDefault?: () => void;
          }) => {
            const total = currentList().length;
            const max = Math.max(0, total - (visibleRowCount ?? total));
            const current = Number(getValue(offsetSignal)) || 0;
            const set = (next: number) => offsetSignal(clamp(next, 0, max));
            if (event.name === "down") {
              event.preventDefault?.();
              set(current + 1);
            } else if (event.name === "up") {
              event.preventDefault?.();
              set(current - 1);
            } else if (event.name === "pagedown") {
              event.preventDefault?.();
              set(current + (visibleRowCount ?? 10));
            } else if (event.name === "pageup") {
              event.preventDefault?.();
              set(current - (visibleRowCount ?? 10));
            } else if (event.name === "home") {
              event.preventDefault?.();
              set(0);
            } else if (event.name === "end") {
              event.preventDefault?.();
              set(max);
            }
          },
        }
      : {}),
    ...(id !== undefined ? { id } : {}),
    ...(order !== undefined ? { order } : {}),
    ...rest,
  };

  return h(
    "box",
    containerProps,
    collapseBelow !== undefined
      ? app.block(app.width, (w) => renderForRows(Number(w) || 0))
      : renderForRows(Number(getValue(app.width)) || 0),
  );
};

registerComponent("markdown", Markdown);
registerComponent("diff", DiffViewer);
registerComponent("logviewer", LogViewer);
registerComponent("log-viewer", LogViewer);
registerComponent("jsoninspector", JSONInspector);
registerComponent("json-inspector", JSONInspector);
registerComponent("json", JSONInspector);
registerComponent("virtuallist", VirtualList);
registerComponent("virtual-list", VirtualList);
registerComponent("filetree", FileTree);
registerComponent("file-tree", FileTree);
registerComponent("streamingtext", StreamingText);
registerComponent("streaming-text", StreamingText);
registerComponent("outputpanel", OutputPanel);
registerComponent("output-panel", OutputPanel);
registerComponent("table", Table);
