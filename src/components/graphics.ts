import { h } from "../jsx.js";
import type { Child, Component, ReadableSignal, LooseProps } from "../types.js";
import { mixColor } from "../styling/colors.js";
import {
  childArgs,
  clamp,
  getApp,
  isSignalLike,
  padEndVisible,
  textWidth,
} from "./helpers.js";
import { registerComponent } from "./registry.js";

export interface SparklineProps extends LooseProps {
  data?: number[] | ReadableSignal<number[]>;
  values?: number[] | ReadableSignal<number[]>;
  width?: number;
  min?: number;
  max?: number;
  color?: string;
  id?: string;
  order?: number;
}

const SPARK_CHARS = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];

function validateLineCoordinates(...coordinates: number[]): void {
  if (!coordinates.every((value) => Number.isSafeInteger(Math.round(value))))
    throw new RangeError(
      "Line coordinates must be finite safe integers after rounding",
    );
}

export function renderSparkline(
  data: number[],
  width?: number,
  minValue?: number,
  maxValue?: number,
): string {
  let values = data.filter((value) => Number.isFinite(value));
  if (values.length === 0) return "";
  if (width !== undefined && width > 0) {
    if (values.length > width) {
      const step = values.length / width;
      const sampled: number[] = [];
      for (let i = 0; i < width; i++)
        sampled.push(values[Math.floor(i * step)] ?? 0);
      values = sampled;
    } else if (values.length < width) {
      values = [
        ...new Array(width - values.length).fill(values[0]!),
        ...values,
      ];
    }
  }
  const min = minValue ?? Math.min(...values);
  const max = maxValue ?? Math.max(...values);
  const range = max - min || 1;
  return values
    .map(
      (value) =>
        SPARK_CHARS[
          clamp(
            Math.round(((value - min) / range) * (SPARK_CHARS.length - 1)),
            0,
            SPARK_CHARS.length - 1,
          )
        ]!,
    )
    .join("");
}

/** One-line unicode sparkline chart. */
export const Sparkline: Component<SparklineProps> = (props) => {
  const app = getApp();
  const { data, values, width, min, max, color = "primary", ...rest } = props;
  const source = data ?? values ?? [];
  if (isSignalLike<number[]>(source)) {
    return h(
      "text",
      { color, ...rest },
      app.bind(source, (list) => renderSparkline(list ?? [], width, min, max)),
    );
  }
  return h(
    "text",
    { color, ...rest },
    renderSparkline(source as number[], width, min, max),
  );
};

export interface BarDatum {
  label?: string;
  name?: string;
  value: number;
  color?: string;
}

export interface BarChartProps extends LooseProps {
  data?: (number | BarDatum)[] | ReadableSignal<(number | BarDatum)[]>;
  values?: (number | BarDatum)[] | ReadableSignal<(number | BarDatum)[]>;
  width?: number;
  max?: number;
  height?: number;
  color?: string;
  showValues?: boolean;
  labelWidth?: number;
  filledChar?: string;
  emptyChar?: string;
}

export const BarChart: Component<BarChartProps> = (props) => {
  const app = getApp();
  const {
    data,
    values,
    width = 20,
    max,
    color = "primary",
    showValues = true,
    labelWidth = 10,
    filledChar = "█",
    emptyChar = "░",
    ...rest
  } = props;
  const source = data ?? values ?? [];
  const renderChart = (list: (number | BarDatum)[]) => {
    const normalized = list.map((item) =>
      typeof item === "number" ? { label: "", value: item } : item,
    );
    const peak =
      max ?? Math.max(1, ...normalized.map((item) => Math.abs(item.value)));
    return h(
      "box",
      { flexDirection: "column" },
      ...normalized.map((item) => {
        const ratio = clamp(Math.abs(item.value) / peak, 0, 1);
        const filled = Math.round(ratio * width);
        const label = item.label ?? item.name ?? "";
        const barColor = item.color ?? color;
        return h(
          "box",
          { flexDirection: "row", gap: 1 },
          ...(label
            ? [h("text", { color: "muted" }, padEndVisible(label, labelWidth))]
            : []),
          h(
            "text",
            { color: barColor },
            `${filledChar.repeat(filled)}${emptyChar.repeat(Math.max(0, width - filled))}`,
          ),
          ...(showValues
            ? [h("text", { color: "muted" }, String(item.value))]
            : []),
        );
      }),
    );
  };
  if (isSignalLike(source)) {
    return h(
      "box",
      { flexDirection: "column", ...rest },
      app.block(source as ReadableSignal<(number | BarDatum)[]>, (list) =>
        renderChart(list ?? []),
      ),
    );
  }
  return h(
    "box",
    { flexDirection: "column", ...rest },
    renderChart(source as (number | BarDatum)[]),
  );
};

export interface ChartSegment {
  label: string;
  value: number;
  color?: string;
}

const CHART_COLORS = ["cyan", "green", "yellow", "magenta", "blue", "red"];

function chartValues(segments: ChartSegment[]): number[] {
  return segments.map(({ value }) =>
    Number.isFinite(value) && value > 0 ? value : 0,
  );
}

export interface PieChartProps extends LooseProps {
  data?: ChartSegment[] | ReadableSignal<ChartSegment[]>;
  /** Diameter in terminal cells, capped at 128. */
  width?: number;
  showLegend?: boolean;
}

const MAX_PIE_WIDTH = 128;

export const PieChart: Component<PieChartProps> = (props) => {
  const { data = [], width = 12, showLegend = true, ...rest } = props;
  const app = getApp();
  if (!Number.isFinite(width) || width < 2)
    throw new RangeError("PieChart width must be at least 2");
  const size = Math.min(MAX_PIE_WIDTH, Math.floor(width));
  const rows = Math.ceil(size / 2);
  const render = (segments: ChartSegment[]) => {
    const values = chartValues(segments);
    const total = values.reduce((sum, value) => sum + value, 0);
    let running = 0;
    const thresholds = values.map((value) => (running += value));
    const last = values.findLastIndex((value) => value > 0);
    const pixel = (x: number, y: number): number => {
      const dx = (x + 0.5 - size / 2) / (size / 2);
      const dy = (y + 0.5 - size / 2) / (size / 2);
      if (dx * dx + dy * dy > 1 || total === 0) return -1;
      const angle = (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI);
      const target = (angle / (2 * Math.PI)) * total;
      let low = 0;
      let high = thresholds.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (thresholds[mid]! > target) high = mid;
        else low = mid + 1;
      }
      return low < thresholds.length ? low : last;
    };
    const color = (index: number) =>
      segments[index]?.color ?? CHART_COLORS[index % CHART_COLORS.length];
    const row = (y: number): Child[] => {
      const result: Child[] = [];
      let previousTop = -2;
      let previousBottom = -2;
      let text = "";
      const flush = () => {
        if (!text) return;
        if (previousTop < 0 && previousBottom < 0) result.push(text);
        else if (previousTop < 0)
          result.push(h("span", { color: color(previousBottom) }, text));
        else
          result.push(
            h(
              "span",
              {
                color: color(previousTop),
                ...(previousBottom >= 0
                  ? { backgroundColor: color(previousBottom) }
                  : {}),
              },
              text,
            ),
          );
      };
      for (let x = 0; x < size; x++) {
        const top = pixel(x, y * 2);
        const bottom = y * 2 + 1 < size ? pixel(x, y * 2 + 1) : -1;
        if (top !== previousTop || bottom !== previousBottom) {
          flush();
          text = "";
          previousTop = top;
          previousBottom = bottom;
        }
        text += top < 0 ? (bottom < 0 ? " " : "▄") : "▀";
      }
      flush();
      return result;
    };
    return h(
      "box",
      { flexDirection: "column" },
      ...Array.from({ length: rows }, (_, y) => h("text", null, ...row(y))),
      ...(showLegend
        ? segments.map((segment, i) =>
            h(
              "text",
              null,
              h("span", { color: color(i) }, "■"),
              ` ${segment.label} ${total ? Math.round((values[i]! / total) * 100) : 0}%`,
            ),
          )
        : []),
    );
  };
  return h(
    "box",
    { flexDirection: "column", ...rest },
    isSignalLike<ChartSegment[]>(data)
      ? app.block(data, (value) => render(value ?? []))
      : render(data),
  );
};

export interface StackedBarDatum {
  label: string;
  segments: ChartSegment[];
}

export interface StackedBarChartProps extends LooseProps {
  data?: StackedBarDatum[] | ReadableSignal<StackedBarDatum[]>;
  width?: number;
  max?: number;
}

export const StackedBarChart: Component<StackedBarChartProps> = (props) => {
  const { data = [], width = 20, max, ...rest } = props;
  const app = getApp();
  if (!Number.isFinite(width) || width < 0)
    throw new RangeError("StackedBarChart width must be nonnegative");
  if (max !== undefined && (!Number.isFinite(max) || max <= 0))
    throw new RangeError("StackedBarChart max must be positive");
  const columns = Math.max(0, Math.floor(width));
  const render = (rows: StackedBarDatum[]) => {
    const allValues = rows.map((row) => chartValues(row.segments));
    const totals = allValues.map((values) => values.reduce((a, b) => a + b, 0));
    const peak = max ?? Math.max(1, ...totals);
    return h(
      "box",
      { flexDirection: "column" },
      ...rows.map((row, i) => {
        const values = allValues[i]!;
        const total = totals[i]!;
        const filled = Math.round(Math.min(total / peak, 1) * columns);
        const exact = values.map((value) =>
          total ? (value / total) * filled : 0,
        );
        const lengths = exact.map(Math.floor);
        let left = filled - lengths.reduce((a, b) => a + b, 0);
        const order = exact
          .map((value, index) => ({ index, fraction: value - lengths[index]! }))
          .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
        for (const { index } of order) {
          if (left-- <= 0) break;
          lengths[index]!++;
        }
        return h(
          "box",
          { flexDirection: "column" },
          h(
            "text",
            null,
            `${row.label} `,
            ...row.segments.map((segment, j) =>
              h(
                "span",
                {
                  color: segment.color ?? CHART_COLORS[j % CHART_COLORS.length],
                },
                "█".repeat(lengths[j]!),
              ),
            ),
            "░".repeat(columns - filled),
            ` ${total}`,
          ),
          ...row.segments.map((segment, j) =>
            h("text", null, `  ${segment.label}: ${values[j]}`),
          ),
        );
      }),
    );
  };
  return h(
    "box",
    { flexDirection: "column", ...rest },
    isSignalLike<StackedBarDatum[]>(data)
      ? app.block(data, (value) => render(value ?? []))
      : render(data),
  );
};

/** High-resolution braille cell canvas (2x4 dots per cell). */
export class BrailleCanvas {
  readonly width: number;
  readonly height: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  private readonly dots: Uint8Array;

  constructor(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelWidth = this.width * 2;
    this.pixelHeight = this.height * 4;
    this.dots = new Uint8Array(this.width * this.height);
  }

  clear(): this {
    this.dots.fill(0);
    return this;
  }

  setPixel(x: number, y: number, on = true): this {
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= this.pixelWidth || py >= this.pixelHeight)
      return this;
    const cellX = Math.floor(px / 2);
    const cellY = Math.floor(py / 4);
    const bitX = px % 2;
    const bitY = py % 4;
    const bit =
      bitX === 0
        ? [0x01, 0x02, 0x04, 0x40][bitY]!
        : [0x08, 0x10, 0x20, 0x80][bitY]!;
    const index = cellY * this.width + cellX;
    if (on) this.dots[index] = (this.dots[index] ?? 0) | bit;
    else this.dots[index] = (this.dots[index] ?? 0) & ~bit;
    return this;
  }

  point(x: number, y: number): this {
    return this.setPixel(x, y, true);
  }

  line(x0: number, y0: number, x1: number, y1: number): this {
    validateLineCoordinates(x0, y0, x1, y1);
    let ax = Math.round(x0),
      ay = Math.round(y0);
    const bx = Math.round(x1),
      by = Math.round(y1);
    const dx = Math.abs(bx - ax);
    const dy = Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1;
    const sy = ay < by ? 1 : -1;
    let err = dx - dy;
    while (true) {
      this.setPixel(ax, ay, true);
      if (ax === bx && ay === by) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        ax += sx;
      }
      if (e2 < dx) {
        err += dx;
        ay += sy;
      }
    }
    return this;
  }

  rect(
    x: number,
    y: number,
    width: number,
    height: number,
    fill = false,
  ): this {
    if (fill) {
      for (let py = y; py < y + height; py++)
        for (let px = x; px < x + width; px++) this.setPixel(px, py, true);
      return this;
    }
    this.line(x, y, x + width - 1, y);
    this.line(x, y + height - 1, x + width - 1, y + height - 1);
    this.line(x, y, x, y + height - 1);
    this.line(x + width - 1, y, x + width - 1, y + height - 1);
    return this;
  }

  plot(values: number[], options: { min?: number; max?: number } = {}): this {
    if (values.length === 0) return this;
    if (
      !values.every(Number.isFinite) ||
      (options.min !== undefined && !Number.isFinite(options.min)) ||
      (options.max !== undefined && !Number.isFinite(options.max))
    )
      throw new RangeError("Plot values and bounds must be finite");
    const min = options.min ?? Math.min(...values);
    const max = options.max ?? Math.max(...values);
    const range = max - min || 1;
    let prevX = 0,
      prevY = 0;
    values.forEach((value, index) => {
      const x =
        values.length === 1
          ? 0
          : (index / (values.length - 1)) * (this.pixelWidth - 1);
      const y = (1 - (value - min) / range) * (this.pixelHeight - 1);
      if (index > 0) this.line(prevX, prevY, x, y);
      else this.setPixel(x, y, true);
      prevX = x;
      prevY = y;
    });
    return this;
  }

  toLines(): string[] {
    const lines: string[] = [];
    for (let cy = 0; cy < this.height; cy++) {
      let line = "";
      for (let cx = 0; cx < this.width; cx++) {
        const bits = this.dots[cy * this.width + cx]!;
        line += String.fromCodePoint(0x2800 + bits);
      }
      lines.push(line);
    }
    return lines;
  }

  toString(): string {
    return this.toLines().join("\n");
  }
}

export function createBrailleCanvas(
  width: number,
  height: number,
): BrailleCanvas {
  return new BrailleCanvas(width, height);
}

export interface BrailleCanvasProps extends LooseProps {
  width?: number;
  height?: number;
  draw?: (canvas: BrailleCanvas) => void;
  points?: [number, number][] | { x: number; y: number }[];
  values?: number[] | ReadableSignal<number[]>;
  color?: string;
  replot?: unknown;
}

/** Braille graphics canvas component; supply a draw callback or numeric series. */
export const BrailleCanvasComponent: Component<BrailleCanvasProps> = (
  props,
) => {
  const app = getApp();
  const {
    width = 30,
    height = 8,
    draw,
    points,
    values,
    color = "primary",
    replot,
    ...rest
  } = props;
  const renderLines = (series?: number[]) => {
    const canvas = new BrailleCanvas(width, height);
    if (series) canvas.plot(series);
    if (points) {
      for (let i = 0; i < points.length; i++) {
        const p = points[i]!;
        const x = Array.isArray(p) ? p[0] : p.x;
        const y = Array.isArray(p) ? p[1] : p.y;
        if (i > 0) {
          const prev = points[i - 1]!;
          const px = Array.isArray(prev) ? prev[0] : prev.x;
          const py = Array.isArray(prev) ? prev[1] : prev.y;
          canvas.line(px, py, x, y);
        } else canvas.point(x, y);
      }
    }
    draw?.(canvas);
    return canvas.toLines();
  };
  const renderBox = (series?: number[]) =>
    h(
      "box",
      { flexDirection: "column", ...rest },
      ...renderLines(series).map((line) => h("text", { color }, line)),
    );
  if (isSignalLike<number[]>(values)) {
    return h(
      "box",
      { flexDirection: "column", ...rest },
      app.block(values, (series) =>
        h(
          "box",
          { flexDirection: "column" },
          ...renderLines(series ?? []).map((line) =>
            h("text", { color }, line),
          ),
        ),
      ),
    );
  }
  void replot;
  return renderBox(values as number[] | undefined);
};

export interface LineChartProps extends LooseProps {
  data?: number[] | ReadableSignal<number[]>;
  values?: number[] | ReadableSignal<number[]>;
  width?: number;
  height?: number;
  color?: string;
  min?: number;
  max?: number;
  axes?: boolean;
}

/** Braille line chart with optional axes bounds. */
export const LineChart: Component<LineChartProps> = (props) => {
  const app = getApp();
  const {
    data,
    values,
    width = 30,
    height = 8,
    color = "primary",
    min,
    max,
    axes = false,
    ...rest
  } = props;
  const source = data ?? values ?? [];
  const render = (series: number[]) => {
    const canvas = new BrailleCanvas(
      axes ? Math.max(1, width - 4) : width,
      height,
    );
    canvas.plot(series, { min, max });
    const lines = canvas.toLines();
    const bounds =
      series.length > 0 ? [Math.max(...series), Math.min(...series)] : [0, 0];
    return h(
      "box",
      { flexDirection: "column" },
      ...lines.map((line, index) =>
        h(
          "box",
          { flexDirection: "row", gap: 1 },
          ...(axes
            ? [
                h(
                  "text",
                  { color: "muted" },
                  padEndVisible(
                    String(
                      index === 0
                        ? bounds[0]
                        : index === lines.length - 1
                          ? bounds[1]
                          : "│",
                    ),
                    3,
                  ),
                ),
              ]
            : []),
          h("text", { color }, line),
        ),
      ),
    );
  };
  if (isSignalLike<number[]>(source)) {
    return h(
      "box",
      { flexDirection: "column", ...rest },
      app.block(source, (list) => render(list ?? [])),
    );
  }
  return h(
    "box",
    { flexDirection: "column", ...rest },
    render(source as number[]),
  );
};

export interface GaugeProps extends LooseProps {
  value?: number | ReadableSignal<number>;
  max?: number;
  width?: number;
  label?: string;
  color?: string;
  showPercent?: boolean;
  unit?: string;
}

export const Gauge: Component<GaugeProps> = (props) => {
  const app = getApp();
  const {
    value = 0,
    max = 100,
    width = 20,
    label,
    color = "primary",
    showPercent = true,
    unit,
    ...rest
  } = props;
  const source = isSignalLike<number>(value)
    ? value
    : app.reactive(Number(value) || 0);
  const rendered = app.bind(source, (current) => {
    const ratio = clamp((Number(current) || 0) / (max || 1), 0, 1);
    const filled = Math.round(ratio * width);
    const bar = `${"█".repeat(filled)}${"░".repeat(Math.max(0, width - filled))}`;
    const suffix = [
      showPercent ? `${Math.round(ratio * 100)}%` : "",
      unit ?? "",
    ]
      .filter(Boolean)
      .join(" ");
    return suffix ? `${bar} ${suffix}` : bar;
  });
  const textColor = app.bind(source, (current) => {
    const ratio = (Number(current) || 0) / (max || 1);
    return ratio > 0.85 ? "error" : ratio > 0.65 ? "warning" : color;
  });
  return h(
    "box",
    { flexDirection: "column", ...rest },
    h(
      "box",
      {
        flexDirection: "row",
        justifyContent: "space-between",
        width: width + 4,
      },
      ...(label ? [h("text", { color: "text" }, label)] : [h("box", {})]),
      ...(unit ? [h("text", { color: "muted" }, unit)] : []),
    ),
    h("text", { color: textColor }, rendered),
  );
};

export interface ProgressRingProps extends LooseProps {
  value?: number | ReadableSignal<number>;
  max?: number;
  label?: string;
  color?: string;
  trackColor?: string;
  filledChar?: string;
  emptyChar?: string;
  showPercent?: boolean;
}

/** Circular progress rendered as a 9x3 block-character ring. */
export const ProgressRing: Component<ProgressRingProps> = (props) => {
  const app = getApp();
  const {
    value = 0,
    max = 100,
    label,
    color = "primary",
    trackColor = "muted",
    filledChar = "█",
    emptyChar = "░",
    showPercent = true,
    ...rest
  } = props;
  const source = isSignalLike<number>(value)
    ? value
    : app.reactive(Number(value) || 0);
  // Clockwise ring cells on a 9x3 grid: top L->R, right, bottom R->L, left.
  const ringCells: [number, number][] = [
    ...Array.from({ length: 7 }, (_, i) => [i + 1, 0] as [number, number]),
    [8, 1],
    ...Array.from({ length: 7 }, (_, i) => [7 - i, 2] as [number, number]),
    [0, 1],
  ];
  const filledFor = (raw: unknown) => {
    const ratio = clamp((Number(raw) || 0) / (max || 1), 0, 1);
    return Math.round(ratio * ringCells.length);
  };
  const renderRing = (raw: unknown) => {
    const filled = filledFor(raw);
    const grid: string[][] = Array.from({ length: 3 }, () =>
      new Array<string>(9).fill(" "),
    );
    const filledCells = new Set<string>();
    ringCells.forEach(([x, y], i) => {
      grid[y]![x] = i < filled ? filledChar : emptyChar;
      if (i < filled) filledCells.add(`${x},${y}`);
    });
    return h(
      "box",
      { flexDirection: "column" },
      ...grid.map((row, y) =>
        h(
          "text",
          null,
          ...row.map((ch, x) =>
            ch === " "
              ? " "
              : h(
                  "span",
                  { color: filledCells.has(`${x},${y}`) ? color : trackColor },
                  ch,
                ),
          ),
        ),
      ),
    );
  };
  const percent = app.bind(source, (raw) => {
    const ratio = clamp((Number(raw) || 0) / (max || 1), 0, 1);
    return showPercent ? `${Math.round(ratio * 100)}%` : "";
  });
  return h(
    "box",
    { flexDirection: "column", alignItems: "center", ...rest },
    ...(label ? [h("text", { color: "text" }, label)] : []),
    app.block(source, (raw) => renderRing(raw)),
    ...(showPercent ? [h("text", { color: "muted" }, percent)] : []),
  );
};

export interface HeatmapProps extends LooseProps {
  data?: number[][] | ReadableSignal<number[][]>;
  values?: number[][] | ReadableSignal<number[][]>;
  palette?: string[];
  cellWidth?: number;
  color?: string;
  showValues?: boolean;
}

const HEAT_CHARS = [" ", "░", "▒", "▓", "█"];

export const Heatmap: Component<HeatmapProps> = (props) => {
  const app = getApp();
  const {
    data,
    values,
    palette,
    cellWidth = 1,
    color = "primary",
    showValues = false,
    ...rest
  } = props;
  const source = data ?? values ?? [];
  const render = (matrix: number[][]) => {
    const flat = matrix.flatMap((row) => row);
    const max = Math.max(1, ...flat.map((value) => Math.abs(value)));
    const min = Math.min(0, ...flat);
    const range = max - min || 1;
    return h(
      "box",
      { flexDirection: "column" },
      ...matrix.map((row) =>
        h(
          "text",
          null,
          ...row.map((value) => {
            const ratio = clamp((value - min) / range, 0, 1);
            const glyphIndex = clamp(
              Math.round(ratio * (HEAT_CHARS.length - 1)),
              0,
              HEAT_CHARS.length - 1,
            );
            const glyph = showValues
              ? padEndVisible(String(value), Math.max(1, cellWidth))
              : HEAT_CHARS[glyphIndex]!.repeat(Math.max(1, cellWidth));
            const cellColor =
              palette && palette.length > 0
                ? palette[
                    clamp(
                      Math.floor(ratio * palette.length),
                      0,
                      palette.length - 1,
                    )
                  ]!
                : color;
            return h("span", { color: cellColor }, glyph);
          }),
        ),
      ),
    );
  };
  if (isSignalLike<number[][]>(source)) {
    return h(
      "box",
      { flexDirection: "column", ...rest },
      app.block(source, (matrix) => render(matrix ?? [])),
    );
  }
  return h(
    "box",
    { flexDirection: "column", ...rest },
    render(source as number[][]),
  );
};

export interface ASCIIArtProps extends LooseProps {
  text?: string | ReadableSignal<string>;
  children?: Child | Child[];
  font?: string;
  color?: string;
}

/** Large ASCII/ANSI banner text backed by OpenTUI's ASCIIFontRenderable. */
export const ASCIIArt: Component<ASCIIArtProps> = (props) => {
  const app = getApp();
  const { text, children, font = "tiny", color = "primary", ...rest } = props;
  const source =
    text ??
    childArgs(children)
      .map((child) => (typeof child === "string" ? child : ""))
      .join("");
  const bound = isSignalLike<string>(source)
    ? app.bind(source as ReadableSignal<string>, (value) => String(value ?? ""))
    : String(source ?? "");
  return h("ascii", { text: bound, font, color, ...rest });
};

export interface ImageProps extends LooseProps {
  source?: unknown;
  src?: string;
  alt?: string;
  fit?: "fit" | "cover" | "fill";
  width?: number;
  height?: number;
  onLoad?: (image: unknown) => void;
  onError?: (error: unknown) => void;
}

/** Image component; falls back to an alt text label when images are unsupported. */
export const Image: Component<ImageProps> = (props) => {
  const {
    source,
    src,
    alt = "[image]",
    fit = "fit",
    onLoad,
    onError,
    ...rest
  } = props;
  const imageSource = source ?? src;
  if (imageSource === undefined)
    return h("text", { color: "muted", ...rest }, alt);
  return h("image", {
    source: imageSource,
    fit,
    ...(onLoad ? { onLoad } : {}),
    ...(onError ? { onError } : {}),
    ...rest,
  });
};

export interface GradientProps extends LooseProps {
  text?: string;
  children?: Child | Child[];
  from?: string;
  to?: string;
  colors?: string[];
  direction?: "horizontal" | "vertical";
  bold?: boolean;
}

/** Multi-color text gradient rendered with per-grapheme colored spans. */
export const Gradient: Component<GradientProps> = (props) => {
  const {
    text,
    children,
    from = "#89b4fa",
    to = "#cba6f7",
    colors,
    direction = "horizontal",
    bold,
    ...rest
  } = props;
  const content =
    text ??
    childArgs(children)
      .map((child) =>
        typeof child === "string" || typeof child === "number"
          ? String(child)
          : "",
      )
      .join("");
  const palette = colors && colors.length >= 2 ? colors : [from, to];
  const lines = content.split("\n");
  const renderLine = (line: string, lineIndex: number) => {
    const chars = Array.from(line);
    return h(
      "text",
      { bold },
      ...chars.map((ch, index) => {
        let t: number;
        if (direction === "vertical")
          t = lines.length <= 1 ? 0 : lineIndex / (lines.length - 1);
        else t = chars.length <= 1 ? 0 : index / (chars.length - 1);
        const scaled = t * (palette.length - 1);
        const seg = Math.min(palette.length - 2, Math.floor(scaled));
        const local = scaled - seg;
        const color = mixColor(palette[seg]!, palette[seg + 1]!, local);
        return h("span", { color }, ch === "" ? " " : ch);
      }),
    );
  };
  return h(
    "box",
    { flexDirection: "column", ...rest },
    ...lines.map(renderLine),
  );
};

/** Simple cell-grid canvas useful for custom graphics and framebuffer-like effects. */
export class CellCanvas {
  readonly width: number;
  readonly height: number;
  private cells: string[][];

  constructor(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.cells = Array.from({ length: this.height }, () =>
      new Array(this.width).fill(" "),
    );
  }

  clear(char = " "): this {
    this.cells = Array.from({ length: this.height }, () =>
      new Array(this.width).fill(char),
    );
    return this;
  }

  set(x: number, y: number, char: string): this {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return this;
    this.cells[y]![x] = char;
    return this;
  }

  point(x: number, y: number, char = "•"): this {
    return this.set(Math.round(x), Math.round(y), char);
  }

  line(x0: number, y0: number, x1: number, y1: number, char = "─"): this {
    validateLineCoordinates(x0, y0, x1, y1);
    let ax = Math.round(x0),
      ay = Math.round(y0);
    const bx = Math.round(x1),
      by = Math.round(y1);
    const dx = Math.abs(bx - ax),
      dy = Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1,
      sy = ay < by ? 1 : -1;
    let err = dx - dy;
    while (true) {
      this.set(ax, ay, char);
      if (ax === bx && ay === by) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        ax += sx;
      }
      if (e2 < dx) {
        err += dx;
        ay += sy;
      }
    }
    return this;
  }

  rect(
    x: number,
    y: number,
    width: number,
    height: number,
    char = "█",
    fill = false,
  ): this {
    if (fill) {
      for (let py = y; py < y + height; py++)
        for (let px = x; px < x + width; px++) this.set(px, py, char);
      return this;
    }
    for (let px = x; px < x + width; px++) {
      this.set(px, y, char);
      this.set(px, y + height - 1, char);
    }
    for (let py = y; py < y + height; py++) {
      this.set(x, py, char);
      this.set(x + width - 1, py, char);
    }
    return this;
  }

  text(x: number, y: number, value: string): this {
    let col = x;
    for (const ch of Array.from(value)) {
      this.set(col, y, ch);
      col += textWidth(ch) || 1;
    }
    return this;
  }

  toLines(): string[] {
    return this.cells.map((row) => row.join(""));
  }

  toString(): string {
    return this.toLines().join("\n");
  }
}

export function createCanvas(width: number, height: number): CellCanvas {
  return new CellCanvas(width, height);
}

export interface CanvasProps extends LooseProps {
  width?: number;
  height?: number;
  draw?: (canvas: CellCanvas) => void;
  color?: string;
  background?: string;
}

/** Cell-grid framebuffer canvas component. */
export const FramebufferCanvas: Component<CanvasProps> = (props) => {
  const {
    width = 40,
    height = 10,
    draw,
    color = "primary",
    background,
    ...rest
  } = props;
  const canvas = new CellCanvas(width, height);
  if (background) canvas.clear(" ");
  draw?.(canvas);
  return h(
    "box",
    { flexDirection: "column", ...rest },
    ...canvas
      .toLines()
      .map((line) =>
        h(
          "text",
          { color, ...(background ? { backgroundColor: background } : {}) },
          line,
        ),
      ),
  );
};

export const Canvas = FramebufferCanvas;
export const Braille = BrailleCanvasComponent;

registerComponent("sparkline", Sparkline);
registerComponent("barchart", BarChart);
registerComponent("bar-chart", BarChart);
registerComponent("piechart", PieChart);
registerComponent("pie-chart", PieChart);
registerComponent("stackedbarchart", StackedBarChart);
registerComponent("stacked-bar-chart", StackedBarChart);
registerComponent("linechart", LineChart);
registerComponent("line-chart", LineChart);
registerComponent("braille", BrailleCanvasComponent);
registerComponent("braillecanvas", BrailleCanvasComponent);
registerComponent("braille-canvas", BrailleCanvasComponent);
registerComponent("gauge", Gauge);
registerComponent("progressring", ProgressRing);
registerComponent("heatmap", Heatmap);
registerComponent("asciiart", ASCIIArt);
registerComponent("ascii-art", ASCIIArt);
registerComponent("image", Image);
registerComponent("gradient", Gradient);
registerComponent("framebuffer", FramebufferCanvas);
registerComponent("framebuffercanvas", FramebufferCanvas);
registerComponent("canvas", FramebufferCanvas);
