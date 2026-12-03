"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, Car, CircleHelp, Download, Layers3, Package, Play, ScanSearch, ShieldAlert, Square, Timer, Wallet, Zap } from "lucide-react";
import {
  analyticsForPeriod, analyticsQuality, analyticsYears, changeRatio, count, defaultAnalyticsYear, filterKeys, filterOptions,
  filterShipments, filters, matchedComparison, metricKeys, metricLabel, metrics, percent, preferredDimension, rankedGroups, reportDates,
  type AnalyticsReport, type Comparison, type Dimension, type Metric, type SelectedFilters,
} from "./analytics-data";
import { audiences, exportReport, type Audience } from "./analytics-report";
import { ComparisonChart, HeatMap, RankingBars, ShareChart, Sparkline, TrendChart, monthLabel } from "./analytics-charts";
import { formatShipmentDate, shipmentTitle, type Shipment } from "./shipments";

const metricIcons = [Activity, Car, Package, Layers3, Wallet, Zap];
const colors = ["indigo", "emerald", "ocean", "rose", "amber"] as const;
type Accent = typeof colors[number];
const tabs = { overview: "Overview", summary: "Executive Summary", quality: "Data Quality" } as const;
type Tab = keyof typeof tabs;
const tour = [
  { id: "aurora-story", label: "Headline", text: "The main figure uses recorded discharge dates. The change compares matched months from the two periods." },
  { id: "aurora-kpis", label: "Key performance indicators", text: "Six indicators show shipment volume, cargo, containers and estimated funds for the same selection." },
  { id: "aurora-trend", label: "Monthly trend", text: "The dashed line marks the average. The highlighted points show the peak and the latest month." },
  { id: "aurora-heat", label: "Brand activity", text: "The heat map shows activity by brand and month. Stronger colors represent higher values." },
  { id: "aurora-alerts", label: "Operational alerts", text: "Alerts highlight concentration, a period decline and records requiring review." },
];

function monthEnds(report: AnalyticsReport, end: string) {
  return report.time.map(({ label }) => {
    const [year, month] = label.split("-").map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return [`${label}-${lastDay}`, end].sort()[0];
  });
}

function Panel({ id, title, icon, note, children }: { id?: string; title: string; icon?: ReactNode; note?: string; children: ReactNode }) {
  return <section id={id} className="aurora-panel">
    <header><span className="aurora-panel-icon">{icon}</span><div><h2>{title}</h2>{note && <p>{note}</p>}</div></header>
    {children}
  </section>;
}

function ShiftChip({ change }: { change: number | null }) {
  if (change === null) return <span className="aurora-shift">No comparison</span>;
  return <span className={`aurora-shift ${change < 0 ? "down" : change > 0 ? "up" : ""}`}>
    {change > 0 && <ArrowUpRight size={15} aria-hidden="true" />}
    {change < 0 && <ArrowDownRight size={15} aria-hidden="true" />}
    {change > 0 ? "+" : ""}{percent(change)}
  </span>;
}

function ShipmentRows({ rows, onView, value, empty }: {
  rows: Shipment[]; onView: (shipment: Shipment) => void; value?: (shipment: Shipment) => string; empty: string;
}) {
  return rows.length ? <ul className="aurora-rows">{rows.map((shipment) => <li key={shipment.reference}>
    <button type="button" className="operations-row" onClick={() => onView(shipment)}><span>{shipmentTitle(shipment)}</span>
      {value && <small>{value(shipment)}</small>}
    </button>
  </li>)}</ul> : <p className="aurora-empty">{empty}</p>;
}

function ExecutiveSummary({ report, comparison, change, ranked, metric, onView }: {
  report: AnalyticsReport; comparison: Comparison; change: number | null;
  ranked: ReturnType<typeof rankedGroups>; metric: Metric; onView: (shipment: Shipment) => void;
}) {
  const leader = ranked[0];
  const active = report.totals[metric];
  return <div className="aurora-grid">
    <Panel title="Executive brief" icon={<Layers3 size={19} />} note="Actuals and outlook for the active filters">
      <dl className="aurora-brief">
        <div><dt>Discharges recorded</dt><dd>{count(report.totals.discharges)}</dd></div>
        <div><dt>Matched-period change</dt><dd><ShiftChip change={change} /></dd></div>
        {leader && active > 0 && <div><dt>Leading group</dt><dd>{leader.label} · {percent(leader.values[metric] / active)}</dd></div>}
        <div><dt>Qatar arrivals expected</dt><dd>{report.forecast.length}</dd></div>
        <div><dt>ETA follow-ups</dt><dd>{report.followUp.length}</dd></div>
      </dl>
      <p className="aurora-note">Comparison uses {comparison.months.length} month{comparison.months.length === 1 ? "" : "s"} with records in both periods.</p>
    </Panel>
    <Panel title="Operational milestones" icon={<Activity size={19} />} note="Counts use actual event dates">
      <dl className="aurora-brief">
        <div><dt>Clearances</dt><dd>{report.events.clearances}</dd></div>
        <div><dt>Deliveries</dt><dd>{report.events.deliveries}</dd></div>
        <div><dt>Closures</dt><dd>{report.events.closures}</dd></div>
      </dl>
    </Panel>
    <Panel title="Qatar arrival forecast" icon={<CalendarDays size={19} />} note="Upcoming ETAs for in-transit shipments">
      <ShipmentRows rows={report.forecast} onView={onView} value={(shipment) => formatShipmentDate(shipment.eta)} empty="No upcoming Qatar ETAs in the selected period." />
    </Panel>
    <Panel title="ETA follow-ups" icon={<Timer size={19} />} note="Overdue ETA in the period or missing Qatar ETA">
      <ShipmentRows rows={report.followUp} onView={onView} value={(shipment) => shipment.eta ? formatShipmentDate(shipment.eta) : "Qatar ETA pending"}
        empty="No ETA follow-ups match these filters." />
    </Panel>
  </div>;
}

export function ShipmentAnalytics({ shipments, today, onView }: { shipments: Shipment[]; today: string; onView: (shipment: Shipment) => void }) {
  const [pickedPeriod, setPickedPeriod] = useState<string>();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<SelectedFilters>({});
  const [metric, setMetric] = useState<Metric>("discharges");
  const [pickedDimension, setDimension] = useState<Dimension>();
  const [audience, setAudience] = useState<Audience>("management");
  const [accent, setAccent] = useState<Accent>(() => {
    if (typeof window === "undefined") return "indigo";
    try {
      const stored = localStorage.getItem("cargotrack-analytics-accent") as Accent;
      return colors.includes(stored) ? stored : "indigo";
    } catch { return "indigo"; }
  });
  const [tab, setTab] = useState<Tab>("overview");
  const [animation, setAnimation] = useState(0);
  const [playback, setPlayback] = useState<number | null>(null);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [focus, setFocus] = useState<{ label: string; rows: Shipment[] }>();
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");
  const drilldown = useRef<HTMLElement>(null);

  const years = analyticsYears(shipments);
  const year = pickedPeriod ?? defaultAnalyticsYear(shipments);
  const previousYear = years.find((option) => option < year && shipments.some(({ dischargedOn }) => dischargedOn?.startsWith(option)));
  const filtered = useMemo(() => filterShipments(shipments, selected), [shipments, selected]);
  const latestEta = filtered.reduce((last, shipment) => shipment.state === "transit" && shipment.eta > last ? shipment.eta : last, "");
  const { start, end } = reportDates(today, latestEta, year, from, to);
  const valid = Boolean(start && end && start <= end);
  const full = useMemo(() => analyticsForPeriod(filtered, valid ? start : "", valid ? end : "", today), [filtered, start, end, today, valid]);
  const stops = monthEnds(full, end);
  const activeEnd = playback === null ? end : stops[playback] ?? end;
  const report = useMemo(() => activeEnd === end ? full : analyticsForPeriod(filtered, start, activeEnd, today), [activeEnd, end, filtered, full, start, today]);
  const comparison = valid ? matchedComparison(report, filtered, start, activeEnd, today, year, previousYear)
    : { current: report.totals, previous: report.totals, months: [], timeline: [], compareStart: "", compareEnd: "" };
  const change = comparison.months.length ? changeRatio(comparison.current[metric], comparison.previous[metric]) : null;
  const dimension = pickedDimension ?? preferredDimension(report.discharged);
  const ranked = rankedGroups(report, dimension, metric);
  const baseline = comparison.previous[metric];
  const gauge = comparison.months.length && baseline > 0 && comparison.current[metric] >= 0
    ? comparison.current[metric] / baseline : null;
  const points = ranked.map(({ label, values }) => ({ label, value: values[metric] }));
  const upper = points.slice(0, 5);
  const lower = [...points].reverse().slice(0, 5);
  const topTotal = report.totals[metric];
  const concentration = topTotal > 0 && points[0] ? points[0].value / topTotal : 0;
  const concentrationSize = points.length <= 5 ? 2 : 3;
  const combinedShare = topTotal > 0 && points.length > concentrationSize
    ? points.slice(0, concentrationSize).reduce((sum, entry) => sum + entry.value, 0) / topTotal : null;
  const quality = useMemo(() => analyticsQuality(valid ? filtered : [], start, activeEnd, metric), [filtered, start, activeEnd, metric, valid]);
  const heat = (tab === "overview" && valid) ? rankedGroups(report, "brand", metric).slice(0, 8).map(({ label, shipments }) => {
    const references = new Set(shipments.map((shipment) => shipment.reference));
    const byMonth = report.time.map((point) => report.records
      .filter(({ shipment }) => references.has(shipment.reference) && shipment.dischargedOn?.startsWith(point.label))
      .reduce((sum, { values }) => sum + values[metric], 0));
    return { label, values: byMonth };
  }) : [];
  const focusRows = focus?.rows.filter((shipment) => report.discharged.some(({ reference }) => reference === shipment.reference)) ?? [];
  const latestActual = report.discharged.at(-1)?.dischargedOn;
  const latestMonthEnd = latestActual && monthEnds(report, activeEnd).at(-1);
  const partialMonth = latestActual && latestMonthEnd && latestActual < latestMonthEnd ? latestActual : undefined;

  useEffect(() => {
    if (playback === null) return;
    const timer = window.setTimeout(() => setPlayback(playback + 1 < stops.length ? playback + 1 : null), 1250);
    return () => window.clearTimeout(timer);
  }, [playback, stops.length]);
  useEffect(() => {
    if (tourStep === null) return;
    const target = document.getElementById(tour[tourStep].id);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "center" });
    const timer = window.setTimeout(() => setTourStep(tourStep + 1 < tour.length ? tourStep + 1 : null), 9500);
    return () => window.clearTimeout(timer);
  }, [tourStep]);
  useEffect(() => {
    if (tourStep === null && playback === null) return;
    const stop = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setPlayback(null); setTourStep(null); }
    };
    window.addEventListener("keydown", stop);
    return () => window.removeEventListener("keydown", stop);
  }, [tourStep, playback]);

  function resetView() {
    setPlayback(null);
    setTourStep(null);
    setFocus(undefined);
  }
  function pick(label: string) {
    const group = ranked.find((entry) => entry.label === label);
    if (!group) return;
    setFocus({ label, rows: group.shipments });
    window.requestAnimationFrame(() => drilldown.current?.scrollIntoView({ block: "nearest" }));
  }
  async function download() {
    setExporting(true);
    setMessage("");
    try { await exportReport(report, start, activeEnd, today, audience, comparison); }
    catch { setMessage("Could not generate the PDF. Try again."); }
    finally { setExporting(false); }
  }

  return <div className="aurora-analytics" data-accent={accent} data-tour={tourStep === null ? undefined : tour[tourStep].id}>
    <header className="aurora-heading">
      <div><p><Activity size={16} aria-hidden="true" /> CargoTrack Analytics</p><h1>Shipment Intelligence</h1></div>
      <div className="aurora-header-actions">
        <label className="aurora-palette">Accent<select aria-label="Accent" value={accent} onChange={(event) => {
          const color = event.target.value as Accent;
          setAccent(color);
          try { localStorage.setItem("cargotrack-analytics-accent", color); } catch { /* Theme stays active for this view. */ }
        }}>{colors.map((color) => <option value={color} key={color}>{color[0].toUpperCase() + color.slice(1)}</option>)}</select></label>
        <button className="detail-button" disabled={!valid} type="button" onClick={() => { setTab("overview"); setAnimation((value) => value + 1); }}><Zap size={16} aria-hidden="true" /> Animate</button>
        <button className="detail-button aurora-action" disabled={!valid} type="button" onClick={() => {
          setTab("overview"); setPlayback(null); setTourStep(tourStep === null ? 0 : null); setAnimation((value) => value + 1);
        }}><Play size={16} aria-hidden="true" /> Present</button>
      </div>
    </header>

    <nav className="aurora-tabs" aria-label="Analytics sections">
      {(Object.keys(tabs) as Tab[]).map((item) => <button key={item} type="button" aria-pressed={tab === item}
        onClick={() => { setTab(item); resetView(); }}>{tabs[item]}</button>)}
    </nav>
    <section className="aurora-panel aurora-filters" aria-label="Analytics filters">
      <div className="aurora-filter-grid">
        <label>Period<select aria-label="Period" value={year} onChange={(event) => { setPickedPeriod(event.target.value); resetView(); }}>
          <option value="">Custom dates</option>{years.map((option) => <option key={option}>{option}</option>)}
        </select></label>
        {!year && <>
          <label>From<input type="date" value={from} onChange={(event) => { setFrom(event.target.value); resetView(); }} /></label>
          <label>To<input type="date" value={to} onChange={(event) => { setTo(event.target.value); resetView(); }} /></label>
        </>}
        {filterKeys.map((key) => <label key={key}>{filters[key].label}<select aria-label={filters[key].label} value={selected[key] ?? ""} onChange={(event) => {
          setSelected({ ...selected, [key]: event.target.value }); resetView();
        }}><option value="">All</option>{filterOptions(shipments, key).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>)}
        <label>Measure<select aria-label="Measure" value={metric} onChange={(event) => { setMetric(event.target.value as Metric); resetView(); }}>
          {metricKeys.map((key) => <option key={key} value={key}>{metrics[key].label}</option>)}
        </select></label>
        <label>Group by<select aria-label="Group by" value={pickedDimension ?? ""} onChange={(event) => {
          setDimension(event.target.value as Dimension || undefined); resetView();
        }}>
          <option value="">Auto ({filters[dimension].label})</option>
          {filterKeys.map((key) => <option key={key} value={key}>{filters[key].label}</option>)}
        </select></label>
      </div>
      <div className="aurora-toolbar">
        <p aria-live="polite"><CalendarDays size={16} aria-hidden="true" />{valid ? `${start} to ${activeEnd}` : "Select a valid date range."}
          {playback !== null && <b className="aurora-shift">Playing {monthLabel(activeEnd.slice(0, 7))}</b>}</p>
        <div>
          <button type="button" className="detail-button" disabled={!Object.values(selected).some(Boolean) && pickedPeriod === undefined && !from && !to && metric === "discharges" && pickedDimension === undefined} onClick={() => {
            setPickedPeriod(undefined); setFrom(""); setTo(""); setSelected({}); setMetric("discharges"); setDimension(undefined); resetView();
          }}>Reset filters</button>
          <button type="button" className="detail-button" disabled={stops.length < 2 && playback === null} onClick={() => {
            setTab("overview"); setTourStep(null); setPlayback(playback === null ? 0 : null); setAnimation((value) => value + 1);
          }}>{playback === null ? <Timer size={16} aria-hidden="true" /> : <Square size={15} aria-hidden="true" />}{playback === null ? "Time Machine" : "Stop playback"}</button>
          <label className="aurora-palette">PDF audience<select aria-label="PDF audience" value={audience} onChange={(event) => setAudience(event.target.value as Audience)}>
            {Object.entries(audiences).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <button type="button" className="detail-button" disabled={!valid || exporting || playback !== null} onClick={() => void download()}>
            <Download size={16} aria-hidden="true" />{exporting ? "Preparing PDF…" : "Export PDF"}
          </button>
        </div>
      </div>
      {message && <p className="arrival-error" role="alert">{message}</p>}
    </section>

    {valid && tab === "overview" && <div className="aurora-content" key={animation}>
      <div className="aurora-grid aurora-top">
        <section id="aurora-story" className="aurora-story">
          <h2>{metrics[metric].label}</h2>
          <strong className="aurora-figure">{metricLabel(metric, topTotal)}</strong>
          <ShiftChip change={change} />
          {gauge !== null && <div className="aurora-gauge">
            <span>Earlier period benchmark</span><strong>{percent(gauge)}</strong>
            <meter min={0} max={Math.max(1.2, gauge)} value={gauge} aria-label="Current value as a proportion of the earlier period" />
          </div>}
          <p>{comparison.months.length ? `${comparison.months.length} matched months · ${metricLabel(metric, comparison.current[metric])} vs ${metricLabel(metric, comparison.previous[metric])}`
            : "Matched months will appear when both periods contain actual discharges."}</p>
        </section>
        <Panel title={`Leading ${filters[dimension].label.toLowerCase()} groups`} icon={<BarChart3 size={19} />} note={metrics[metric].label}>
          <RankingBars points={upper} metric={metric} onPick={pick} />
        </Panel>
      </div>
      <div id="aurora-kpis" className="aurora-kpis">
        {metricKeys.map((key, index) => {
          const Icon = metricIcons[index];
          return <button type="button" key={key} className="aurora-kpi" aria-pressed={metric === key} onClick={() => { setMetric(key); setFocus(undefined); }}
            style={{ "--kpi-index": index } as CSSProperties}>
            <span><Icon size={17} aria-hidden="true" />{metrics[key].label}</span>
            <strong title={metricLabel(key, report.totals[key])}>{metricLabel(key, report.totals[key])}</strong>
            <ShiftChip change={comparison.months.length ? changeRatio(comparison.current[key], comparison.previous[key]) : null} />
            <Sparkline values={report.time.map(({ values }) => values[key])} label={`Monthly ${metrics[key].label.toLowerCase()}`} />
          </button>;
        })}
      </div>
      <div className="aurora-grid aurora-trend-grid">
        <Panel id="aurora-trend" title="Monthly trend" icon={<Activity size={19} />} note={metrics[metric].label}>
          <TrendChart points={report.time.map(({ label, values }) => ({ label, value: values[metric] }))} metric={metric} />
        </Panel>
        <Panel title={`Share by ${filters[dimension].label.toLowerCase()}`} icon={<Layers3 size={19} />} note={metrics[metric].label}>
          <ShareChart points={points} metric={metric} onPick={pick} />
        </Panel>
        <Panel id="aurora-heat" title="Brand by month" icon={<CalendarDays size={19} />} note="Up to eight leading brands">
          <HeatMap months={report.time.map(({ label }) => label)} rows={heat} metric={metric} />
        </Panel>
        <Panel title="Leaderboard" icon={<BarChart3 size={19} />} note={`Ranked by ${metrics[metric].label.toLowerCase()}`}>
          <div className="aurora-leader"><div><h3>Top 5</h3><RankingBars points={upper} metric={metric} onPick={pick} /></div>
            <div><h3>Bottom 5</h3><RankingBars points={lower} metric={metric} onPick={pick} /></div></div>
        </Panel>
        <Panel title="Matched-period comparison" icon={<BarChart3 size={19} />} note={comparison.months.length ? `Earlier period ${comparison.compareStart} to ${comparison.compareEnd}` : undefined}>
          <ComparisonChart points={comparison.timeline.flatMap(({ label, values, previous }) => previous ? [{ label, value: values[metric], prior: previous[metric] }] : [])} metric={metric} />
        </Panel>
        <Panel id="aurora-alerts" title="Insights & alerts" icon={<ShieldAlert size={19} />}>
          <ul className="aurora-alerts">
            {change !== null && <li data-level={change <= -.1 ? "critical" : "normal"}><strong>{percent(Math.abs(change))} {change < 0 ? "lower" : change > 0 ? "higher" : "change"}</strong><span>Matched-month comparison</span></li>}
            {points.length > 1 && concentration > 0 && <li data-level={concentration >= .5 ? "critical" : concentration >= .35 ? "warning" : "normal"}><strong>{points[0].label} · {percent(concentration)}</strong><span>Share of the selected measure</span></li>}
            {combinedShare !== null && <li data-level={combinedShare >= .8 ? "critical" : combinedShare >= .6 ? "warning" : "normal"}><strong>{percent(combinedShare)} in the top {concentrationSize}</strong><span>Group concentration</span></li>}
            {quality.scanned > 0 && <li data-level={quality.rows.length / quality.scanned >= .1 ? "critical" : quality.rows.length ? "warning" : "normal"}><strong>{quality.rows.length} of {quality.scanned} need review</strong><span>Records with a flagged value</span></li>}
            {quality.observations >= 4 && quality.outliers > 0 && <li data-level={quality.outliers / quality.observations >= .05 ? "critical" : "warning"}><strong>{quality.outliers} unusually high</strong><span>Above the upper quartile by three interquartile ranges</span></li>}
          </ul>
          {partialMonth && <p className="aurora-note">Latest recorded discharge {formatShipmentDate(partialMonth)}.</p>}
          {!quality.scanned && !points.length && <p className="aurora-empty">No records match the selected filters.</p>}
        </Panel>
      </div>
      <div className="aurora-grid">
        <Panel title="Vehicles by brand and model" icon={<Car size={19} />} note="Select a brand or model to inspect its shipments">
          <div className="aurora-models">{[...report.groups].sort(([a], [b]) => a.localeCompare(b)).map(([brand, models]) => <details key={brand}>
            <summary>{brand}<strong>{count([...models.values()].flat().reduce((sum, entry) => sum + entry.quantity, 0))}</strong></summary>
            {[...models].sort(([a], [b]) => a.localeCompare(b)).map(([model, entries]) => <button key={model} type="button" className="operations-row"
              onClick={() => { setFocus({ label: `${brand} · ${model}`, rows: [...new Map(entries.map(({ shipment }) => [shipment.reference, shipment])).values()] }); }}>
              <span>{model}</span><strong>{count(entries.reduce((sum, entry) => sum + entry.quantity, 0))}</strong>
            </button>)}
          </details>)}</div>
          {!report.groups.size && <p className="aurora-empty">No vehicle discharges match these filters.</p>}
        </Panel>
        <section ref={drilldown} className="aurora-drilldown">
          <Panel title={focus?.label ?? "Contributing shipments"} icon={<ScanSearch size={19} />}>
            <ShipmentRows rows={focusRows} onView={onView} value={(shipment) => formatShipmentDate(shipment.dischargedOn!)} empty="Choose a chart group or a vehicle model." />
          </Panel>
        </section>
      </div>
    </div>}

    {valid && tab === "summary" && <ExecutiveSummary report={report} comparison={comparison} change={change} ranked={ranked} metric={metric} onView={onView} />}
    {valid && tab === "quality" && <Panel title="Data Quality" icon={<ScanSearch size={19} />} note="Uses ATD where available, otherwise ETA. Undated rows are included for review.">
      <div className="aurora-quality-stats">
        <span><b>{count(quality.scanned)}</b> records evaluated</span><span><b>{count(quality.rows.length)}</b> flagged records</span>
        <span><b>{count(quality.duplicates)}</b> duplicate groups</span><span><b>{count(quality.outliers)}</b> unusually high values</span>
      </div>
      {quality.rows.length ? <div className="aurora-table-scroll"><table className="aurora-table">
        <thead><tr><th scope="col">Shipment</th><th scope="col">Flagged fields</th></tr></thead>
        <tbody>{quality.rows.map(({ shipment, issues }) => <tr key={shipment.reference}>
          <th scope="row"><button type="button" className="shipment-title-button" onClick={() => onView(shipment)}>{shipmentTitle(shipment)}</button></th>
          <td>{issues.join(" · ")}</td>
        </tr>)}</tbody>
      </table></div> : <p className="aurora-empty">No issues detected for the selected filters.</p>}
    </Panel>}
    {tourStep !== null && <aside className="aurora-tour" aria-live="polite" aria-label="Guided presentation">
      <strong><CircleHelp size={17} aria-hidden="true" /> {tour[tourStep].label} · {tourStep + 1}/{tour.length}</strong>
      <p>{tour[tourStep].text}</p>
      <div>
        <button type="button" className="detail-button" onClick={() => setTourStep(null)}>Stop</button>
        <button type="button" className="detail-button" disabled={tourStep === 0} onClick={() => setTourStep(tourStep - 1)}>Back</button>
        <button type="button" className="detail-button aurora-action" onClick={() => { setTourStep(tourStep + 1 < tour.length ? tourStep + 1 : null); setAnimation((value) => value + 1); }}>{tourStep + 1 < tour.length ? "Next" : "Finish"}</button>
      </div>
    </aside>}
  </div>;
}
