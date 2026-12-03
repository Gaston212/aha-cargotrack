import { useId, type CSSProperties } from "react";
import { count, metricLabel, percent, type Metric } from "./analytics-data";

const palette = ["var(--aurora-main)", "#38c9be", "#f2be5c", "#f27ba0", "#a992fa", "#5dd39e", "#ff9466", "#5cc4f2"];
const seriesColor = (index: number) => palette[index % palette.length];
const monthFormatter = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
export const monthLabel = (key: string) => monthFormatter.format(new Date(`${key}-01T00:00:00Z`));

type Point = { label: string; value: number };

export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(1, ...values);
  const points = values.map((value, index) => `${index / Math.max(1, values.length - 1) * 96 + 2},${25 - (value / max * 22)}`);
  return values.length > 1 && <svg className="aurora-spark" viewBox="0 0 100 28" role="img" aria-label={label}>
    <path d={`M 2,28 L ${points.join(" L ")} L 98,28 Z`} fill="currentColor" opacity=".13" />
    <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
  </svg>;
}

export function TrendChart({ points, metric }: { points: Point[]; metric: Metric }) {
  const id = useId();
  if (!points.length) return <p className="aurora-empty">No actual discharges match these filters.</p>;
  const high = Math.max(...points.map(({ value }) => value));
  const max = Math.max(1, high) * 1.13;
  const average = points.reduce((sum, { value }) => sum + value, 0) / points.length;
  const plot = (value: number) => 174 - value * 155 / max;
  const dots = points.map(({ label, value }, index) => ({ label, value, x: points.length === 1 ? 315 : 27 + index / (points.length - 1) * 570, y: plot(value) }));
  const start = dots[0];
  const end = dots.at(-1)!;
  const line = dots.slice(1).reduce((path, point, index) => {
    const previous = dots[index];
    const middle = (previous.x + point.x) / 2;
    return `${path} C ${middle} ${previous.y}, ${middle} ${point.y}, ${point.x} ${point.y}`;
  }, `M ${start.x} ${start.y}`);
  const peak = dots.find(({ value }) => value === high);
  return <figure className="aurora-trend">
    <svg viewBox="0 0 625 216" role="img" aria-label="Monthly actuals and period average">
      <defs><linearGradient id={id} x2="0" y2="1">
        <stop stopColor="var(--aurora-main)" stopOpacity=".37" /><stop offset="100%" stopColor="var(--aurora-main)" stopOpacity="0" />
      </linearGradient></defs>
      {[19, 58, 96, 135, 174].map((y) => <line key={y} x1="27" y1={y} x2="597" y2={y} className="aurora-gridline" />)}
      <line x1="27" y1={plot(average)} x2="597" y2={plot(average)} className="aurora-average" />
      <path d={`${line} L ${end.x} 174 L ${start.x} 174 Z`} fill={`url(#${id})`} />
      <path d={line} className="aurora-trend-line" />
      {dots.map(({ label, value, x, y }, index) => <g key={label}>
        <circle cx={x} cy={y} r={label === peak?.label || index === dots.length - 1 ? 5 : 2.7} className="aurora-trend-dot">
          <title>{label} · {metricLabel(metric, value)}</title>
        </circle>
        {(index === dots.length - 1 || index % Math.ceil(dots.length / 9) === 0) &&
          <text x={x} y="199" textAnchor={index === 0 && dots.length > 1 ? "start" : index === dots.length - 1 && dots.length > 1 ? "end" : "middle"}>{monthLabel(label)}</text>}
      </g>)}
    </svg>
    <figcaption><span>Monthly average <strong>{metricLabel(metric, average)}</strong></span>
      {peak && <span>Peak <strong>{monthLabel(peak.label)} · {metricLabel(metric, peak.value)}</strong></span>}</figcaption>
  </figure>;
}

export function RankingBars({ points, metric, onPick }: { points: Point[]; metric: Metric; onPick: (label: string) => void }) {
  const max = Math.max(1, ...points.map(({ value }) => value));
  if (!points.length) return <p className="aurora-empty">No matching groups.</p>;
  return <ol className="aurora-ranks">
    {points.map(({ label, value }, index) => <li key={label}>
      <button type="button" className="aurora-rank" onClick={() => onPick(label)} style={{ "--series": seriesColor(index), "--fill": `${100 * value / max}%` } as CSSProperties}>
        <span className="aurora-rank-position">{index + 1}</span>
        <span className="aurora-rank-name">{label}</span><strong>{metricLabel(metric, value)}</strong>
        <span className="aurora-rank-track" aria-hidden="true"><i /></span>
      </button>
    </li>)}
  </ol>;
}

export function ShareChart({ points, metric, onPick }: { points: Point[]; metric: Metric; onPick: (label: string) => void }) {
  const positive = points.filter(({ value }) => value > 0);
  const head = positive.slice(0, 6);
  const extra = positive.slice(6).reduce((sum, point) => sum + point.value, 0);
  const slices = extra ? [...head, { label: "Other groups", value: extra }] : head;
  const total = slices.reduce((sum, point) => sum + point.value, 0);
  if (!total) return <p className="aurora-empty">No positive values to show.</p>;
  let angle = 0;
  const segments = slices.map(({ value }, index) => {
    const start = angle;
    angle += 100 * value / total;
    return `${seriesColor(index)} ${start}% ${angle}%`;
  });
  return <div className="aurora-share">
    <div className="aurora-donut" style={{ "--segments": `conic-gradient(${segments.join(",")})` } as CSSProperties}>
      <div><strong>{count(total)}</strong><small>{metric === "invoices" || metric === "fund" ? metric === "invoices" ? "USD" : "QAR" : "TOTAL"}</small></div>
    </div>
    <ol className="aurora-legend">
      {slices.map(({ label, value }, index) => {
        const content = <><i style={{ background: seriesColor(index) }} /><span>{label}</span><strong>{percent(value / total)}</strong></>;
        return <li key={`${label}-${index}`}>{index === head.length ? <span>{content}</span> : <button type="button" onClick={() => onPick(label)}>{content}</button>}</li>;
      })}
    </ol>
  </div>;
}

export function ComparisonChart({ points, metric }: { points: { label: string; value: number; prior: number }[]; metric: Metric }) {
  if (!points.length) return <p className="aurora-empty">No months with actuals in both periods.</p>;
  const max = Math.max(1, ...points.flatMap(({ value, prior }) => [value, prior]));
  return <div className="aurora-compare-scroll"><div className="aurora-compare" aria-label="Current and earlier period by matched month">
    {points.map(({ label, value, prior }) => <div key={label} className="aurora-compare-month">
      <div className="aurora-compare-bars" title={`${label} · ${metricLabel(metric, value)} current / ${metricLabel(metric, prior)} earlier`}>
        <span style={{ "--fill": `${value / max * 100}%` } as CSSProperties}><small className="sr-only">{metricLabel(metric, value)} current</small></span>
        <span style={{ "--fill": `${prior / max * 100}%` } as CSSProperties}><small className="sr-only">{metricLabel(metric, prior)} earlier</small></span>
      </div><small>{monthLabel(label)}</small>
    </div>)}
  </div><p className="aurora-compare-key"><b>Current period</b><b>Earlier period</b></p></div>;
}

export function HeatMap({ months, rows, metric }: { months: string[]; rows: { label: string; values: number[] }[]; metric: Metric }) {
  const max = Math.max(0, ...rows.flatMap(({ values }) => values));
  if (!max) return <p className="aurora-empty">No values to map.</p>;
  return <div className="aurora-table-scroll"><table className="aurora-table aurora-heat">
    <thead><tr><th scope="col">Brand</th>{months.map((month) => <th scope="col" key={month}>{monthLabel(month)} {month.slice(2, 4)}</th>)}</tr></thead>
    <tbody>{rows.map(({ label, values }) => <tr key={label}><th scope="row">{label}</th>
      {values.map((value, index) => <td key={months[index]} style={{ "--heat": `${(value ? 9 + 55 * value / max : 0)}%` } as CSSProperties}
        title={`${label}, ${months[index]} · ${metricLabel(metric, value)}`}>{value ? count(value) : "—"}</td>)}
    </tr>)}</tbody>
  </table></div>;
}
