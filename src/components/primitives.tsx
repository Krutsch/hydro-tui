// deno-lint-ignore no-unused-vars -- h is the classic JSX factory, referenced by transpiled output
import { h } from "../jsx.js";
import { MAX_LINK_URL_BYTES } from "@opentui/core";
import type {
  Child,
  Component,
  StyleProps,
  LooseProps,
  ReadableSignal,
} from "../types.js";
import { childArgs, getApp, isSignalLike } from "./helpers.js";

export type CommonProps = StyleProps & {
  children?: Child | Child[];
  [key: string]: unknown;
};

export interface TextProps extends LooseProps {
  children?: Child | Child[];
  text?: string | number;
  [key: string]: unknown;
}

export const Box: Component<CommonProps> = (props) => {
  const { children, ...rest } = props;
  return <box {...rest}>{children}</box>;
};

export const Text: Component<TextProps> = (props) => {
  const { children, text, ...rest } = props;
  return (
    <text {...rest}>
      {children === undefined && text !== undefined ? String(text) : children}
    </text>
  );
};

export const Span: Component<TextProps> = (props) => {
  const { children, text, ...rest } = props;
  return (
    <span {...rest}>
      {children === undefined && text !== undefined ? String(text) : children}
    </span>
  );
};

export interface LinkProps extends TextProps {
  href?: string;
}

/** Inline OSC 8 hyperlink, rendered as plain text in unsupported terminals. */
export const Link: Component<LinkProps> = (props) => {
  const { href, children, text, ...rest } = props;
  if (
    typeof href !== "string" ||
    href.length === 0 ||
    // deno-lint-ignore no-control-regex -- control bytes must not enter OSC 8
    /[\u0000-\u001f\u007f-\u009f]/.test(href) ||
    new TextEncoder().encode(href).length > MAX_LINK_URL_BYTES
  ) {
    throw new TypeError(
      "Link href must be a nonempty URL without control characters",
    );
  }
  return (
    <span underline {...rest} link={href}>
      {children ?? text ?? href}
    </span>
  );
};

export interface MarkupTextProps extends LooseProps {
  content?: string | ReadableSignal<string>;
}

/** Render [text](fg:red,bg:black,mod:bold+underline) inline markup. */
export const MarkupText: Component<MarkupTextProps> = (props) => {
  const { content = "", ...rest } = props;
  const app = getApp();
  const render = (value: string) => {
    const parts: Child[] = [];
    const pattern = /\[([^\]\n]*)\]\(([^)\n]*)\)/g;
    let position = 0;
    for (const match of value.matchAll(pattern)) {
      const style: Record<string, unknown> = {};
      let valid = true;
      for (const entry of match[2]!.split(",")) {
        const [key, val, ...extra] = entry.trim().split(":");
        if (extra.length || !val) {
          valid = false;
          break;
        }
        if ((key === "fg" || key === "bg") && /^[\w#-]+$/.test(val)) {
          style[key === "fg" ? "color" : "backgroundColor"] = val;
        } else if (key === "mod") {
          for (const mod of val.split("+")) {
            if (
              ![
                "bold",
                "dim",
                "italic",
                "underline",
                "strikethrough",
                "inverse",
              ].includes(mod)
            ) {
              valid = false;
              break;
            }
            style[mod] = true;
          }
        } else {
          valid = false;
          break;
        }
      }
      if (!valid) continue;
      parts.push(value.slice(position, match.index));
      parts.push(<span {...style}>{match[1]}</span>);
      position = match.index! + match[0].length;
    }
    parts.push(value.slice(position));
    return parts;
  };
  return (
    <text {...rest}>
      {isSignalLike<string>(content)
        ? app.block(content, (value) => render(value ?? ""))
        : render(content)}
    </text>
  );
};

export const Row: Component<CommonProps> = (props) => {
  const { children, ...rest } = props;
  return (
    <row flexDirection="row" {...rest}>
      {children}
    </row>
  );
};

export const Column: Component<CommonProps> = (props) => {
  const { children, ...rest } = props;
  return (
    <column flexDirection="column" {...rest}>
      {children}
    </column>
  );
};

export const Stack: Component<CommonProps> = (props) => {
  const { children, ...rest } = props;
  return <stack {...rest}>{children}</stack>;
};

export const Spacer: Component<CommonProps> = (props) => {
  return <spacer flexGrow={1} {...props} />;
};

export interface DividerProps extends LooseProps {
  vertical?: boolean;
  label?: string;
  [key: string]: unknown;
}

export const Divider: Component<DividerProps> = (props) => {
  const { vertical, label, ...rest } = props;
  if (vertical) {
    return (
      <box
        width={1}
        height="100%"
        backgroundColor="border"
        flexShrink={0}
        {...rest}
      />
    );
  }
  if (label) {
    const width = typeof props.width === "number" ? props.width : 40;
    const line = "─";
    const labelText = ` ${label} `;
    const remaining = Math.max(0, width - labelText.length);
    const left = line.repeat(Math.floor(remaining / 2));
    const right = line.repeat(Math.ceil(remaining / 2));
    return (
      <text color="border" {...rest}>{`${left}${labelText}${right}`}</text>
    );
  }
  return <divider height={1} backgroundColor="border" {...rest} />;
};

export interface ScrollBoxProps extends CommonProps {
  scrollTop?: number;
  stickyScroll?: boolean;
  scrollY?: boolean;
  scrollX?: boolean;
  [key: string]: unknown;
}

export const ScrollBox: Component<ScrollBoxProps> = (props) => {
  const { children, ...rest } = props;
  return (
    <scrollbox flexGrow={1} {...rest}>
      {children}
    </scrollbox>
  );
};

export interface StaticProps extends CommonProps {
  items?: (Child | string)[];
}

/**
 * Renders output that behaves like permanent/static terminal history. New
 * items are appended in order and stay mounted while the rest of the UI updates.
 */
export const Static: Component<StaticProps> = (props) => {
  const { children, items, ...rest } = props;
  const content: Child[] = [];
  for (const item of items ?? [])
    content.push(typeof item === "string" ? <text>{item}</text> : item);
  content.push(...childArgs(children));
  return (
    <box flexDirection="column" flexShrink={0} {...rest}>
      {content}
    </box>
  );
};

export const Center: Component<CommonProps> = (props) => {
  const { children, ...rest } = props;
  return (
    <center alignItems="center" justifyContent="center" {...rest}>
      {children}
    </center>
  );
};

export default {
  Box,
  Text,
  Span,
  Row,
  Column,
  Stack,
  Spacer,
  Divider,
  ScrollBox,
  Static,
  Center,
};
