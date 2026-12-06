"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Activity, BarChart3, CalendarDays, ChevronDown, CircleHelp, Database, Filter, Globe, Layers3, Play, Printer, RotateCw, ScanSearch, ShieldAlert, Square, Timer, TrendingUp, Zap } from "lucide-react";
import { vehicleGroups } from "./received-vehicles";
import { Bars, Heat, PeriodColumns, Share, Trend } from "./vba-charts";
import { locale, periodText, translate, valueText, type Language, type Message } from "./analytics-language";
import { buildDataset, dashboard, fields, quality, type Dataset, type Field, type Measure, type Selection } from "./vba-analytics";
import { shipmentTitle, type Shipment } from "./shipments";

const accents = ["indigo","emerald","ocean","rose","amber"] as const;
type Accent = typeof accents[number];
const screens = ["overview","summary","quality","data"] as const;
type Screen = typeof screens[number];
const tour = [
  { id: "report-story", label: "keyFigures", text: "sumStory" },
  { id: "report-ranking", label: "rank", text: "rankStory" },
  { id: "report-trend", label: "trend", text: "trendStory" },
  { id: "report-heat", label: "heat", text: "heatStory" },
  { id: "report-alerts", label: "insights", text: "qualityStory" },
] as const;

function Panel({ id, icon, title, note, children }: { id?: string; icon: ReactNode; title: string; note?: string; children: ReactNode }) {
  return <section id={id} className="aurora-panel">
    <header><span className="aurora-panel-icon" aria-hidden="true">{icon}</span><div><h2>{title}</h2>{note && <p>{note}</p>}</div></header>{children}
  </section>;
}
function GridTable({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  return <div className="aurora-table-scroll"><table className="aurora-table">
    <thead><tr>{columns.map((col, index) => <th key={index} scope="col">{col}</th>)}</tr></thead>
    <tbody>{rows.map((cells,index) => <tr key={index}>{cells.map((cell,i) => i === 0 ? <th key={i} scope="row">{cell}</th> : <td key={i}>{cell}</td>)}</tr>)}</tbody>
  </table></div>;
}

type ReportRow = ReturnType<typeof dashboard>["selected"][number];
type KPIRow = ReturnType<typeof dashboard>["snapshots"][number];
function caption(kpi: KPIRow, name: (key?: Measure) => string, t: (key: Message) => string, language: Language) {
  if (kpi.kind === "average") return `${t("average")} · ${name(kpi.measure)}`;
  if (kpi.kind === "distinct") return `${t("count")} · ${name(kpi.field)}`;
  if (kpi.kind === "share") return `${t("leading")} · ${name(kpi.field)}`;
  return name(kpi.measure);
}

export function ShipmentAnalytics({ shipments, onView }: { shipments: Shipment[]; onView: (shipment: Shipment) => void }) {
  const [language, setLanguage] = useState<Language>("en");
  const [accent, setAccent] = useState<Accent>("indigo");
  const [screen,setScreen] = useState<Screen>("overview");
  const [dateField, setDate] = useState<Field>();
  const [measure, setMeasure] = useState<Measure>();
  const [period, setPeriod] = useState<string>();
  const [selection, setSelection] = useState<Selection>({});
  const [tick, setTick] = useState(0);
  const [play, setPlay] = useState<number | null>(null);
  const [step, setStep] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [detail,setDetail] = useState<{label: string; rows: ReportRow[]}>();
  const targets = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      setLanguage(localStorage.getItem("cargo-analytics-language") === "ar" ? "ar" : "en");
      const saved = document.documentElement.dataset.palette ?? localStorage.getItem("cargotrack-analytics-accent");
      if (saved && accents.includes(saved as Accent)) setAccent(saved as Accent);
    } catch { /* Use the session defaults. */ }
  }, []);
  const data = useMemo(() => buildDataset(shipments,dateField,measure),[shipments,dateField,measure]);
  const check = useMemo(() => quality(data),[data]);
  const selected = period === "" || data.periods.choices.includes(period ?? "") ? period ?? "" : data.periods.initial;
  const full = useMemo(() => dashboard(data,selection,selected),[data,selection,selected]);
  const frames = full.trend.map(({ rows }) => rows.reduce((last, { day }) => day > last ? day : last, ""));
  const active = play === null ? full : dashboard(data,selection,selected,frames[play]);
  const t = (key: Message) => translate(language,key);
  const name = (field?: Measure) => !field ? t("group") : field === "records" ? t("records") : language === "ar" ? fields[field].ar : fields[field].label;
  const format = (value: number | null | undefined, field?: Measure, short = false) => {
    if (value == null) return "—";
    const currency = field && field !== "records" && "currency" in fields[field] ? (fields[field] as {currency:string}).currency : undefined;
    return new Intl.NumberFormat(locale(language),{
      ...(currency ? { style: "currency", currency, currencyDisplay: "code" } : {}),
      ...(short && Math.abs(value) >= 1e6 ? { notation: "compact", maximumFractionDigits: 1 } : { maximumFractionDigits: 2 }),
    }).format(value);
  };
  const percent = (value: number, signed = false) => new Intl.NumberFormat(locale(language),{ style:"percent", maximumFractionDigits:1, signDisplay:signed ? "exceptZero" : "auto" }).format(value);
  const valueLabel = (value: string) => value.startsWith("#band:") ? `${t("band")} ${format(Number(value.slice(6)))}` : valueText(language,value);
  const dateLabel = (key: string) => periodText(language,key);
  const mainFormat = (value: number) => format(value,data.main,true);
  const qualityCount = check.flagged.length + data.audit.invalidDates + data.audit.invalidNumbers;
  const mainKpi = active.snapshots[0];
  const activeChange = mainKpi?.change;
  const observed = active.selected.length;
  const categoryFilters = data.profiles.filter(({field,distinct}) => ["category","item"].includes(fields[field].kind) && distinct >= 2 && distinct <= 30)
    .map(({field}) => {
      const options = [...new Set(data.rows.map(({values}) => String(values[field] ?? "")))].sort();
      const choices = selection[field] ?? [];
      return { field, control: <details key={field} className="aurora-slicer">
        <summary><Filter size={14} aria-hidden="true" /><span>{name(field)}{choices.length ? ` · ${choices.length}` : ""}</span><ChevronDown size={14} aria-hidden="true" /></summary>
        <div><button type="button" className="detail-button" disabled={!choices.length} onClick={() => { setSelection({...selection,[field]:[]}); stop(); }}>{t("clear")}</button>
          {options.map((value) => <label key={value}><input type="checkbox" checked={choices.includes(value)} onChange={(event) => toggleFilter(field,value,event.target.checked)} /><bdi>{valueLabel(value)}</bdi></label>)}
        </div>
      </details> };
    });

  useEffect(() => {
    if (play == null) return;
    const timer = window.setTimeout(() => setPlay(play + 1 < frames.length ? play + 1 : null),1200);
    return () => window.clearTimeout(timer);
  },[play,frames.length]);
  useEffect(() => {
    if (step == null) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(tour[step].id)?.scrollIntoView({ block:"center", behavior:reduced ? "instant" : "smooth" });
    const timer = window.setTimeout(() => setStep(step + 1 < tour.length ? step + 1 : null),9500);
    return () => window.clearTimeout(timer);
  },[step]);
  useEffect(() => {
    function close(event: KeyboardEvent) {
      if (event.key === "Escape") { setPlay(null); setStep(null); }
    }
    window.addEventListener("keydown",close);
    return () => window.removeEventListener("keydown",close);
  },[]);

  function stop() { setPlay(null); setStep(null); setDetail(undefined); setPage(0); }
  function toggleFilter(field: Field, value: string, checked: boolean) {
    setSelection((old) => ({ ...old,[field]:checked ? [...(old[field] ?? []),value] : (old[field] ?? []).filter((item) => item !== value) }));
    stop();
  }
  function pick(entries: typeof full.ranked, label: string) {
    const group = entries.find((entry) => entry.label === label);
    if (!group) return;
    setDetail({ label, rows: group.rows });
    window.requestAnimationFrame(() => targets.current?.scrollIntoView({block:"nearest"}));
  }
  function chooseAccent(value: Accent) {
    setAccent(value);
    document.documentElement.dataset.palette = value;
    try { localStorage.setItem("cargotrack-analytics-accent",value); } catch { /* Session preference. */ }
  }
  const formatKpi = (row: KPIRow, value: number | null) => row.kind === "share" && value != null ? percent(value) : format(value,row.measure,true);
  const empty = <p className="aurora-empty">{t("noRows")}</p>;
  const reportDays = full.selected.map(({ day }) => day).filter(Boolean).sort();
  const firstReportDay = reportDays.at(0);
  const lastReportDay = reportDays.at(-1);
  const reportDate = firstReportDay && lastReportDay
    ? firstReportDay === lastReportDay ? firstReportDay : `${firstReportDay} — ${lastReportDay}`
    : t("noDateRange");
  const reportFilters = Object.entries(selection)
    .filter(([, values]) => values.length > 0)
    .map(([field, values]) => `${name(field as Field)} · ${values.map(valueLabel).join(", ")}`);
  const comparisonNote = active.matched ? `${t("matching")} · ${format(active.matched)}. ${t("matchedHint")}` : selected ? t("noComparison") : t("differentPeriods");
  const leading = active.ranked.at(0);
  const lowest = active.ranked.at(-1);
  const findings = [
    ...(leading ? [{ label:t("leadGroup"), result:`${valueLabel(leading.label)} · ${mainFormat(leading.value)}`, tone: (active.firstShare ?? 0) >= .5 ? "critical" : (active.firstShare ?? 0) >= .35 ? "warning" : "" }] : []),
    ...(lowest && active.ranked.length > 1 ? [{ label:t("lowGroup"),result:`${valueLabel(lowest.label)} · ${mainFormat(lowest.value)}`,tone:"" }] : []),
    ...(active.concentration != null ? [{ label:`${t("concentration")} (${active.count})`,result:percent(active.concentration),tone:active.concentration >= .8 ? "critical" : active.concentration >= .6 ? "warning" : "" }] : []),
    ...(activeChange != null ? [{ label:t(activeChange < 0 ? "decline" : "change"),result:percent(activeChange,true),tone:activeChange <= -.1 ? "critical" : "" }] : []),
    { label:t("findings"),result:format(qualityCount),tone:data.rows.length && qualityCount / data.rows.length >= .1 ? "critical" : "" },
  ];
  const recommendations = [
    ...((active.firstShare ?? 0) >= .35 ? [t("wide")] : []),
    ...((activeChange ?? 0) <= -.1 ? [t("performance")] : []),
    ...(qualityCount ? [t("cleanUp")] : []),
  ];
  const auditRows = [...Object.entries(data.audit),...Object.entries(check.totals)].map(([key,value]) =>
    [t(key as Message),format(value),t(key === "invalidDates" || key === "invalidNumbers" ? "cleared" : key in data.audit ? "normalized" : "kept")]);
  if (check.partial) auditRows.push([t("partial"),format(1),check.partial]);
  const fieldProfiles = data.profiles.map(({ field, blanks, distinct,min,max,samples }) => {
    const kind = fields[field].kind;
    const detected = [data.dateField,data.main,data.first,data.second,data.detail,data.negative].includes(field);
    const cell = (value: string | number | null) => value == null ? "—" : typeof value === "number" ? format(value,field) : valueLabel(value);
    return [name(field), detected ? t("selectedField") : "—", t(kind), format(blanks), format(distinct), cell(min), cell(max), <bdi key={field}>{samples.map(cell).join(" · ")}</bdi>];
  });
  const visibleColumns: Field[] = [...new Set<Field>(["id",...(data.dateField ? [data.dateField] : []),"brand","model","cargo","carrier","qty","invoice","fund","status"])];
  const rowsPerPage = 25;
  const pageCount = Math.max(1,Math.ceil(active.selected.length / rowsPerPage));
  const modelBreakdown = vehicleGroups(active.selected.map(({ shipment }) => shipment)).groups;
  const cleanRows = active.selected.slice(page * rowsPerPage,(page + 1)*rowsPerPage);

  function executive() {
    return <>
      <Panel title={t("keyFigures")} icon={<BarChart3 size={19} />} note={comparisonNote}>
        <GridTable columns={[t("indicator"),t("allData"),selected ? dateLabel(selected) : t("current"),active.earlier ? dateLabel(active.earlier) : t("previous"),t("change")]}
          rows={active.snapshots.map((entry) => [caption(entry,name,t,language),formatKpi(entry,entry.all),formatKpi(entry,active.matched && entry.now != null ? entry.now : entry.value),
            formatKpi(entry,active.matched ? entry.past : null),entry.change == null ? "—" : percent(entry.change,true)])} />
      </Panel>
      {!!active.compareTrend.length && <Panel title={t("matching")} icon={<CalendarDays size={19} />} note={`${dateLabel(selected)} · ${dateLabel(active.earlier)}`}>
        <PeriodColumns points={active.compareTrend} format={mainFormat} label={(label) => format(Number(label))}
          current={t("current")} previous={t("previous")} />
      </Panel>}
      <div className="aurora-grid">
        <Panel title={t("insights")} icon={<Activity size={19} />}>
          <ul className="aurora-alerts">{findings.map(({label,result,tone}) => <li key={label} data-level={tone}><strong>{result}</strong><span>{label}</span></li>)}</ul>
        </Panel>
        <Panel title={t("recommendation")} icon={<CircleHelp size={19} />}>
          <ul className="report-notes">{(recommendations.length ? recommendations : [t("neutral")]).map((line) => <li key={line}>{line}</li>)}</ul>
        </Panel>
      </div>
      <Panel title={t("leader")} icon={<TrendingUp size={19} />} note={`${name(data.main)} · ${name(data.detail)}`}>
        <GridTable columns={[t("top"),name(data.main),t("bottom"),name(data.main)]} rows={active.items.slice(0,5).map((entry,i) => {
          const bottom = active.items.at(-1-i)!;
          return [valueLabel(entry.label),mainFormat(entry.value),valueLabel(bottom.label),mainFormat(bottom.value)];
        })} />
      </Panel>
    </>;
  }

  function qualityReport(interactive: boolean) {
    return <>
      <Panel title={t("quality")} icon={<ScanSearch size={19} />} note={`${t("rowCount")} ${format(shipments.length)} · ${t("cleanRows")} ${format(data.rows.length)}`}>
        <GridTable columns={[t("checks"),t("affected"),t("action")]} rows={auditRows} />
      </Panel>
      <Panel title={t("profile")} icon={<Database size={19} />}>
        <GridTable columns={[t("field"),t("role"),t("type"),t("blanks"),t("distinct"),t("min"),t("max"),t("samples")]} rows={fieldProfiles} />
      </Panel>
      <Panel title={t("missingFlags")} icon={<ShieldAlert size={19} />}>
        {check.flagged.length ? <GridTable columns={[t("records"),t("checks")]} rows={check.flagged.map(({row,keys}) => [
          interactive ? <button type="button" className="shipment-title-button" key={row.shipment.reference} onClick={() => onView(row.shipment)}><bdi>{shipmentTitle(row.shipment)}</bdi></button>
            : <bdi key={row.shipment.reference}>{shipmentTitle(row.shipment)}</bdi>,
          keys.map((key) => t(key)).join(" · "),
        ])} /> : <p className="aurora-empty">{t("noFlags")}</p>}
      </Panel>
    </>;
  }

  return <div className="aurora-analytics" lang={language} dir={language === "ar" ? "rtl" : "ltr"} data-tour={step == null ? undefined : tour[step].id}>
    <header className="aurora-heading">
      <div><p><Activity size={17} aria-hidden="true" /> {t("activity")}</p><h1>{t("title")}</h1></div>
      <div className="aurora-header-actions">
        <button type="button" className="detail-button" onClick={() => {
          const next = language === "en" ? "ar" : "en";
          setLanguage(next);
          try { localStorage.setItem("cargo-analytics-language",next); } catch { /* Session preference. */ }
        }} aria-label={t("language")}><Globe size={16} aria-hidden="true" /> {language === "en" ? "العربية" : "English"}</button>
        <label className="aurora-palette">{t("palette")}<select aria-label={t("palette")} value={accent} onChange={(event) => chooseAccent(event.target.value as Accent)}>
          {accents.map((value) => <option key={value} value={value}>{t(value)}</option>)}
        </select></label>
        <button type="button" className="detail-button" onClick={() => { setScreen("overview"); setTick((n) => n + 1); }}><Zap size={16} aria-hidden="true" />{t("animate")}</button>
        <button type="button" className="detail-button aurora-action" disabled={!observed} onClick={() => { setScreen("overview"); setPlay(null); setStep(step == null ? 0 : null); setTick((n) => n + 1); }}><Play size={16} aria-hidden="true" />{t("present")}</button>
      </div>
    </header>
    <nav className="aurora-tabs" aria-label={t("title")}>{screens.map((item) => <button type="button" key={item} aria-pressed={screen===item} onClick={() => { setScreen(item); stop(); }}>{t(item)}</button>)}</nav>
    <section className="aurora-panel aurora-filters" aria-label={t("filters")}>
      <div className="aurora-filter-grid">
        <label>{t("period")}<select aria-label={t("period")} value={selected} onChange={(event) => { setPeriod(event.target.value); stop(); }}>
          <option value="">{t("all")}</option>{data.periods.choices.map((choice) => <option value={choice} key={choice}>{dateLabel(choice)}</option>)}
        </select></label>
        <label>{t("measure")}<select aria-label={t("measure")} value={measure ?? ""} onChange={(event) => { setMeasure(event.target.value ? event.target.value as Measure : undefined); stop(); }}>
          <option value="">{name(data.main)} · {t("auto")}</option><option value="records">{t("records")}</option>
          {data.profiles.filter(({field,distinct}) => fields[field].kind === "number" && distinct > 0).map(({field}) => <option key={field} value={field}>{name(field)}</option>)}
        </select></label>
        {categoryFilters.filter(({ field }) => field === "brand" || field === "cargo").map(({ control }) => control)}
      </div>
      <details className="aurora-more-filters">
        <summary>{t("moreFilters")}</summary>
        <div className="aurora-filter-grid">
          <label>{t("date")}<select aria-label={t("date")} value={dateField ?? ""} onChange={(event) => { setDate(event.target.value ? event.target.value as Field : undefined); setPeriod(undefined); stop(); }}>
            <option value="">{data.dateField ? name(data.dateField) : "—"} · {t("auto")}</option>{data.dateCandidates.map(({field}) => <option key={field} value={field}>{name(field)}</option>)}
          </select></label>
          {categoryFilters.filter(({ field }) => field !== "brand" && field !== "cargo").map(({ control }) => control)}
        </div>
      </details>
      <div className="aurora-toolbar">
        <p aria-live="polite"><Database size={16} aria-hidden="true" /> {t("selected")} {format(observed)} / {format(data.rows.length)}
          {play != null && frames[play] && <span className="aurora-shift">{t("playing")} {dateLabel(frames[play])}</span>}</p>
        <div>
          <button type="button" className="detail-button" onClick={() => { setDate(undefined);setMeasure(undefined);setPeriod(undefined);setSelection({});stop(); }}>{t("reset")}</button>
          <button type="button" className="detail-button" onClick={() => { setTick((n) => n+1);stop(); }}><RotateCw size={16} aria-hidden="true" />{t("refresh")}</button>
          <button type="button" className="detail-button" title={t("playHelp")} disabled={frames.length < 2 && play == null} onClick={() => {
            setScreen("overview");setStep(null);setPlay(play == null ? 0 : null);setTick((n) => n+1);
          }}>{play == null ? <Timer size={16} aria-hidden="true" /> : <Square size={15} aria-hidden="true" />}{t(play == null ? "play" : "stop")}</button>
          <button type="button" className="detail-button aurora-action" disabled={play != null || !full.selected.length} onClick={() => void document.fonts.ready.then(() => window.print())}><Printer size={16} aria-hidden="true" />{t("print")}</button>
        </div>
      </div>
    </section>

    {screen === "overview" && <div className="aurora-content" key={tick}>
      <div className="aurora-grid aurora-top">
        <section className="aurora-story" id="report-story">
          <h2>{name(data.main)}</h2><strong className="aurora-figure">{format(active.totalValue,data.main,true)}</strong>
          <span className="aurora-shift">{activeChange == null ? t("noComparison") : percent(activeChange,true)}</span>
          <p>{comparisonNote}</p>
          {mainKpi?.past && mainKpi.now != null && mainKpi.now >= 0 && mainKpi.past > 0 ?
            <div className="aurora-gauge"><span>{t("progress")}</span><strong>{percent(mainKpi.now/mainKpi.past)}</strong>
              <meter min={0} max={Math.max(1,mainKpi.now/mainKpi.past)} value={mainKpi.now/mainKpi.past} aria-label={t("progress")} /></div> : null}
        </section>
        <Panel id="report-ranking" title={t("rank")} icon={<BarChart3 size={19} />} note={data.first ? `${name(data.main)} · ${name(data.first)}` : t("distribution")}>
          {active.ranked.length ? <Bars points={active.ranked.slice(0,7)} format={mainFormat} label={valueLabel} onPick={(label) => pick(active.ranked,label)} /> : empty}
        </Panel>
      </div>
      <div className="aurora-kpis">{active.snapshots.map((entry,i) => <article className="aurora-kpi" key={`${entry.name}-${entry.field ?? entry.measure}`} style={{ "--kpi-index": i } as CSSProperties}>
        <span><Activity size={16} aria-hidden="true" />{caption(entry,name,t,language)}</span><strong title={entry.kind === "share" ? formatKpi(entry,entry.value) : format(entry.value,entry.measure)}>{formatKpi(entry,entry.value)}</strong>
        <span className={`aurora-shift ${entry.change == null || !entry.change ? "" : entry.change * entry.polarity < 0 ? "down" : "up"}`}>{entry.change == null ? t("noComparison") : percent(entry.change,true)}</span>
        {entry.points.length > 1 && <svg className="aurora-spark" viewBox="0 0 120 27" aria-hidden="true">
          <polyline points={entry.points.map((value,j) => `${j * 116 / (entry.points.length-1) + 2},${24 - 21 * (value - Math.min(0,...entry.points)) / Math.max(1,Math.max(...entry.points) - Math.min(0,...entry.points))}`).join(" ")}
            fill="none" stroke="currentColor" strokeWidth="1.8" vectorEffect="non-scaling-stroke" /></svg>}
      </article>)}</div>
      <div className="aurora-grid aurora-trend-grid">
        <Panel id="report-trend" title={t("trend")} icon={<TrendingUp size={19} />} note={name(data.main)}>
          {active.trend.length ? <Trend points={active.trend} format={mainFormat} date={dateLabel} title={t("trend")} averageLabel={t("average")}
            secondary={data.secondary ? { label:name(data.secondary), values:active.trend.map(({secondary}) => secondary ?? 0),
              format:(value) => format(value,data.secondary,true) } : undefined} /> : <p className="aurora-empty">{t("noDate")}</p>}
        </Panel>
        <Panel title={t("share")} icon={<Layers3 size={19} />} note={`${name(data.main)} · ${name(data.share)}`}>
          <Share points={active.share} format={mainFormat} percent={percent} label={valueLabel} empty={t("noPositive")} onPick={(label) => pick(active.share,label)} />
        </Panel>
        <Panel id="report-heat" title={t("heat")} icon={<Activity size={19} />} note={data.first ? `${name(data.main)} · ${name(data.first)}` : t("distribution")}>
          {active.heat.length && active.trend.length ? <Heat rows={active.heat} labels={active.trend.map(({label}) => label)} name={valueLabel} group={name(data.first)} format={mainFormat} date={dateLabel} /> : empty}
        </Panel>
        <Panel title={t("leader")} icon={<BarChart3 size={19} />} note={`${name(data.main)} · ${name(data.detail)}`}>
          {active.items.length ? <div className="aurora-leader"><div><h3>{t("top")}</h3><Bars points={active.items.slice(0,5)} format={mainFormat} label={valueLabel} onPick={(label) => pick(active.items,label)} /></div>
            <div><h3>{t("bottom")}</h3><Bars points={[...active.items].reverse().slice(0,5)} format={mainFormat} label={valueLabel} onPick={(label) => pick(active.items,label)} /></div></div> : empty}
        </Panel>
        <Panel title={t("alternate")} icon={<BarChart3 size={19} />} note={`${name(data.second)} · ${name(data.negative ?? data.secondary ?? "records")}`}>
          {active.secondary.length ? <Bars points={active.secondary.slice(0,8)} format={(value) => format(value,data.negative ?? data.secondary ?? "records",true)} label={valueLabel} onPick={(label) => pick(active.secondary,label)} /> : empty}
        </Panel>
        <Panel id="report-alerts" title={t("insights")} icon={<ShieldAlert size={19} />}>
          <ul className="aurora-alerts">{findings.map(({label,result,tone}) => <li key={label} data-level={tone}><strong>{result}</strong><span>{label}</span></li>)}</ul>
        </Panel>
      </div>
      {!!modelBreakdown.length && <Panel title={t("modelBreakdown")} icon={<BarChart3 size={19} />}>
        <GridTable columns={[name("brand"), name("model"), t("vehicleUnits")]}
          rows={modelBreakdown.map(([, group]) => [group.brand, group.model, format(group.quantity)])} />
      </Panel>}
      {detail && <section ref={targets}><Panel title={t("drill")} icon={<ScanSearch size={19} />} note={valueLabel(detail.label)}>
        <ul className="aurora-rows">{detail.rows.map(({shipment}) => <li key={shipment.reference}><button type="button" className="operations-row" onClick={() => onView(shipment)}><bdi>{shipmentTitle(shipment)}</bdi></button></li>)}</ul>
      </Panel></section>}
    </div>}
    {screen === "summary" && <div className="aurora-content">{executive()}</div>}
    {screen === "quality" && <div className="aurora-content">{qualityReport(true)}</div>}
    {screen === "data" && <Panel title={t("data")} icon={<Database size={19} />} note={t("reference")}>
      {cleanRows.length ? <>
        <GridTable columns={visibleColumns.map(name)} rows={cleanRows.map((row) => visibleColumns.map((field) => field === "id" ?
          <button type="button" key={field} className="shipment-title-button" aria-label={`${t("open")} ${row.shipment.reference}`} onClick={() => onView(row.shipment)}><bdi>{row.shipment.reference}</bdi></button>
          : <bdi key={field}>{typeof row.values[field] === "number" ? format(row.values[field],field) : valueLabel(String(row.values[field] ?? ""))}</bdi>))} />
        <div className="aurora-toolbar"><p>{t("following")} {format(page+1)} / {format(pageCount)}</p>
          <div><button type="button" className="detail-button" disabled={!page} onClick={() => setPage(page-1)}>{t("back")}</button>
            <button type="button" className="detail-button" disabled={page+1 >= pageCount} onClick={() => setPage(page+1)}>{t("next")}</button></div>
        </div>
      </> : empty}
    </Panel>}
    {step != null && <aside className="aurora-tour" aria-live="polite" aria-label={t("present")}>
      <strong>{t(tour[step].label)} · {format(step+1)} / {format(tour.length)}</strong><p>{t(tour[step].text)}</p>
      <div><button type="button" className="detail-button" onClick={() => setStep(null)}>{t("stop")}</button>
        <button type="button" className="detail-button" disabled={step === 0} onClick={() => setStep(step-1)}>{t("back")}</button>
        <button type="button" className="detail-button aurora-action" onClick={() => setStep(step+1 < tour.length ? step+1 : null)}>{t(step+1 < tour.length ? "next" : "finish")}</button></div>
    </aside>}
    <div className="report-print">
      <h1>{t("printTitle")}</h1>
      <p>{t("reference")} · {t("records")} <bdi>{format(full.selected.length)}</bdi></p>
      <p>{t("period")} · <bdi>{selected ? dateLabel(selected) : t("all")}</bdi> · {name(data.dateField)} · <bdi>{reportDate}</bdi></p>
      {!!reportFilters.length && <p>{t("filters")} · <bdi>{reportFilters.join(" / ")}</bdi></p>}
      {executive()}
      <h2 className="report-quality-heading">{t("registerQuality")}</h2>
      {qualityReport(false)}
    </div>
  </div>;
}
