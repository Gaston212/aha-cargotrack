import { useId, type CSSProperties } from "react";

export type ChartPoint = { label: string; value: number };
const tones = ["var(--aurora-main)","#39d6bf","#f0bf68","#f184aa","#a78bfa","#3baae8","#fb9969"];
const hue = (i: number) => tones[i % tones.length];

export function Trend({ points, format, date, title, averageLabel, secondary }: {
  points: ChartPoint[]; format: (n: number) => string; date: (key: string) => string; title: string; averageLabel: string; secondary?: { label: string; values: number[]; format: (n: number) => string };
}) {
  const id = useId();
  if (!points.length) return null;
  const average = points.reduce((sum, point) => sum + point.value,0) / points.length;
  const mainMaximum = Math.max(0,...points.map(({value}) => value));
  const secondaryMaximum = Math.max(0,...(secondary?.values ?? []));
  const alternateAxis = mainMaximum > 0 && secondaryMaximum > 0 && (mainMaximum / secondaryMaximum > 5 || secondaryMaximum / mainMaximum > 5);
  const maximum = Math.max(1,mainMaximum,alternateAxis ? 0 : secondaryMaximum);
  const minimum = Math.min(0,...points.map(({value}) => value),...(alternateAxis ? [] : secondary?.values ?? []));
  const y = (value: number) => 165 - (value - minimum) / (maximum - minimum) * 137;
  const secondaryMin = Math.min(0,...(secondary?.values ?? []));
  const y2 = (value: number) => alternateAxis ? 165 - (value - secondaryMin) / (secondaryMaximum - secondaryMin) * 137 : y(value);
  const coordinates = points.map(({ value }, i) => ({ x: points.length === 1 ? 300 : 34 + i * 529 / (points.length - 1), y: y(value) }));
  const [start] = coordinates;
  const end = coordinates.at(-1)!;
  const line = coordinates.slice(1).reduce((path, point, index) => {
    const prior = coordinates[index];
    const midpoint = (point.x + prior.x) / 2;
    return `${path} C ${midpoint} ${prior.y}, ${midpoint} ${point.y}, ${point.x} ${point.y}`;
  },`M ${start.x} ${start.y}`);
  const peak = points.findIndex(({ value }) => value === mainMaximum);
  return <figure className="aurora-trend">
    <svg viewBox="0 0 600 203" role="img" aria-label={title}>
      <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="var(--aurora-main)" stopOpacity=".38" />
        <stop offset="1" stopColor="var(--aurora-main)" stopOpacity="0" /></linearGradient></defs>
      {[28,63,97,131,165].map((tick) => <line key={tick} x1="34" x2="563" y1={tick} y2={tick} className="aurora-gridline" />)}
      <line x1="34" x2="563" y1={y(average)} y2={y(average)} className="aurora-average" />
      <path d={`${line} L ${end.x} 165 L ${start.x} 165 Z`} fill={`url(#${id})`} />
      <path d={line} className="aurora-trend-line" />
      {secondary && <>
        <polyline points={secondary.values.map((value,i) => `${coordinates[i].x},${y2(value)}`).join(" ")} className="report-secondary-line" />
        {secondary.values.map((value,i) => <circle key={points[i].label} cx={coordinates[i].x} cy={y2(value)} r="2.4" className="report-secondary-dot">
          <title>{date(points[i].label)} · {secondary.format(value)}</title>
        </circle>)}
      </>}
      {coordinates.map(({ x,y },i) => <g key={points[i].label}><circle cx={x} cy={y} r={i === peak || i === coordinates.length - 1 ? 5 : 2.5} className="aurora-trend-dot">
        <title>{date(points[i].label)} · {format(points[i].value)}</title></circle>
        {(i % Math.ceil(points.length / 6) === 0 || i === points.length - 1) && <text x={x} y="188" textAnchor="middle">{date(points[i].label)}</text>}
      </g>)}
    </svg>
    <figcaption><span>{averageLabel} <strong>{format(average)}</strong></span>{secondary && <span className="report-secondary-key">{secondary.label}</span>}</figcaption>
  </figure>;
}

export function Bars({ points, format, label, onPick }: {
  points: ChartPoint[]; format: (n: number) => string; label: (name: string) => string; onPick: (key: string) => void;
}) {
  const max = Math.max(1,...points.map(({value}) => Math.abs(value)));
  return <ol className="aurora-ranks">{points.map(({label: key, value},i) => <li key={key}>
    <button type="button" className="aurora-rank" style={{ "--series": value < 0 ? "#ff849f" : hue(i), "--fill": `${100 * Math.abs(value) / max}%` } as CSSProperties} onClick={() => onPick(key)}>
      <span className="aurora-rank-position">{i+1}</span><bdi className="aurora-rank-name">{label(key)}</bdi><strong>{format(value)}</strong>
      <span className="aurora-rank-track" aria-hidden="true"><i /></span>
    </button>
  </li>)}</ol>;
}

export function Share({ points, format, percent, label, onPick, empty }: {
  points: ChartPoint[]; format: (n: number) => string; percent: (n: number) => string; label: (name: string) => string;
  onPick: (key: string) => void; empty: string;
}) {
  const positive = points.filter(({ value }) => value > 0).slice(0,8);
  const total = positive.reduce((sum, point) => sum + point.value, 0);
  if (!total) return <p className="aurora-empty">{empty}</p>;
  let start = 0;
  const segments = positive.map(({ value }, i) => {
    const from = start;
    start += 100 * value / total;
    return `${hue(i)} ${from}% ${start}%`;
  });
  return <div className="aurora-share">
    <div className="aurora-donut" style={{ "--segments": `conic-gradient(${segments.join(",")})` } as CSSProperties}><div><strong>{format(total)}</strong></div></div>
    <ol className="aurora-legend">{positive.map(({ label: key,value },i) => <li key={key}>
      <button type="button" onClick={() => onPick(key)}><i style={{ background: hue(i) }} /><bdi>{label(key)}</bdi><strong>{percent(value/total)}</strong></button>
    </li>)}</ol>
  </div>;
}

export function Heat({ rows, labels, name, format, date, group }: {
  rows: { label: string; values: number[] }[]; labels: string[]; name: (key: string) => string;
  format: (n: number) => string; date: (key: string) => string; group: string;
}) {
  const top = Math.max(1,...rows.flatMap(({values}) => values.map(Math.abs)));
  return <div className="aurora-table-scroll"><table className="aurora-table aurora-heat">
    <thead><tr><th scope="col">{group}</th>{labels.map((key) => <th scope="col" key={key}>{date(key)}</th>)}</tr></thead>
    <tbody>{rows.map(({ label,values }) => <tr key={label}><th scope="row"><bdi>{name(label)}</bdi></th>
      {values.map((value,i) => <td key={labels[i]} style={{ "--heat": `${value ? 10 + 50 * Math.abs(value) / top : 0}%` } as CSSProperties}>
        {value ? format(value) : "—"}</td>)}</tr>)}</tbody>
  </table></div>;
}


export function PeriodColumns({ points, format, label, current, previous }: {
  points: { label: string; value: number; previous: number }[]; format: (n: number) => string;
  label: (key: string) => string; current: string; previous: string;
}) {
  const max = Math.max(1,...points.flatMap(({ value,previous }) => [Math.abs(value),Math.abs(previous)]));
  return <figure className="report-comparison">
    <div className="report-column-scroll">
      {points.map((point) => <div className="report-period" key={point.label}>
        <div className="report-bars">{[point.value,point.previous].map((value,i) =>
          <span key={i} title={`${i === 0 ? current : previous}: ${format(value)}`} data-negative={value < 0 || undefined}
            style={{ "--fill": `${100 * Math.abs(value) / max}%` } as CSSProperties}><span className="sr-only">{format(value)}</span></span>)}</div>
        <small>{label(point.label)}</small>
      </div>)}
    </div>
    <figcaption><span>{current}</span><span>{previous}</span></figcaption>
  </figure>;
}
