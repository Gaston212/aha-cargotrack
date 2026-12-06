import { calculateRegisterFinance } from "./shipment-finance";
import { calculateEstimatedFund } from "./estimated-fund";
import { shipmentContainerCount, shipmentStates, type Shipment } from "./shipments";

export const fields = {
  id: { label: "Shipment ID", ar: "معرّف الشحنة", kind: "id", read: (s: Shipment) => s.reference },
  eta: { label: "Qatar ETA", ar: "الوصول المتوقع إلى قطر", kind: "date", read: (s: Shipment) => s.eta },
  atd: { label: "Qatar ATA", ar: "الوصول الفعلي إلى قطر", kind: "date", read: (s: Shipment) => s.arrivedOn || s.dischargedOn },
  cleared: { label: "Clearance date", ar: "تاريخ التخليص", kind: "date", read: (s: Shipment) => s.clearedOn },
  delivered: { label: "Delivery date", ar: "تاريخ التسليم", kind: "date", read: (s: Shipment) => s.deliveredOn },
  closed: { label: "Closure date", ar: "تاريخ الإغلاق", kind: "date", read: (s: Shipment) => s.closedOn },
  status: { label: "Shipment status", ar: "حالة الشحنة", kind: "category", read: (s: Shipment) => shipmentStates[s.state] },
  brand: { label: "Brand", ar: "العلامة التجارية", kind: "category", read: (s: Shipment) => s.brand },
  model: { label: "Model", ar: "الطراز", kind: "item", read: (s: Shipment) => s.vehicleModels?.length ? s.vehicleModels.map(({ model }) => model).join(" + ") : s.model },
  cargo: { label: "Product type", ar: "نوع البضاعة", kind: "category", read: (s: Shipment) => s.cargo },
  mode: { label: "Shipping mode", ar: "طريقة الشحن", kind: "category", read: (s: Shipment) => s.shipmentMode ?? "Container" },
  origin: { label: "Origin location", ar: "ميناء التحميل", kind: "category", read: (s: Shipment) => s.origin },
  destination: { label: "Destination location", ar: "الوجهة", kind: "category", read: (s: Shipment) => s.destination },
  carrier: { label: "Carrier company", ar: "شركة النقل", kind: "category", read: (s: Shipment) => s.carrier },
  agent: { label: "Local agent", ar: "الوكيل المحلي", kind: "category", read: (s: Shipment) => s.shippingLine },
  bl: { label: "Bill of lading", ar: "رقم بوليصة الشحن", kind: "id", read: (s: Shipment) => s.billOfLading },
  booking: { label: "Booking reference", ar: "مرجع الحجز", kind: "id", read: (s: Shipment) => s.bookingReference },
  qty: { label: "Cargo quantity", ar: "كمية البضاعة", kind: "number", read: (s: Shipment) => s.cargoQuantity },
  units: { label: "Freight units", ar: "وحدات الشحن", kind: "number", read: (s: Shipment) => s.freightUnits },
  containers: { label: "Container count", ar: "عدد الحاويات", kind: "number", read: (s: Shipment) =>
    (s.shipmentMode ?? "Container") === "Container" && (s.freightUnits != null || s.containerCounts) ? shipmentContainerCount(s) : undefined },
  invoice: { label: "Invoice amount (QAR)", ar: "قيمة الفواتير بالريال", kind: "number", currency: "QAR", read: (s: Shipment) => calculateRegisterFinance(s).invoiceQar },
  actualExpenses: { label: "Actual local expenses", ar: "المصاريف المحلية الفعلية", kind: "number", currency: "QAR", read: (s: Shipment) => s.finance?.actualExpenses },
  fund: { label: "Estimated cost", ar: "التكلفة المقدّرة", kind: "number", currency: "QAR", read: (s: Shipment) => calculateEstimatedFund(s)?.total },
} as const;

export type Field = keyof typeof fields;
export type Measure = Field | "records";
type Cell = string | number | null;
type Row = { shipment: Shipment; values: Record<Field, Cell>; day: string };
type Counts = { spaces: number; casing: number; numbers: number; dates: number; invalidNumbers: number; invalidDates: number };
export const fieldKeys = Object.keys(fields) as Field[];
const blank = (value: unknown) => value == null || (typeof value === "string" && !value.trim());
const dateKey = (year: number, month: number, day: number) => `${String(year).padStart(4,"0")}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
const normalizeDigits = (value: string) => value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
const tidy = (value: string) => value.replace(/[\s\u00a0\u202f]+/gu, " ").trim();

function parseNumber(value: string) {
  const clean = normalizeDigits(value).replace(/[\s']/g, "").replaceAll("٫", ".").replaceAll("٬", ",").replace(/^\((.*)\)$/, "-$1");
  const comma = clean.lastIndexOf(",");
  const dot = clean.lastIndexOf(".");
  const number = comma < 0 ? clean
    : dot >= 0 ? dot > comma ? clean.replaceAll(",", "") : clean.replaceAll(".", "").replace(",", ".")
    : /^[+-]?\d{1,3}(,\d{3})+$/.test(clean) ? clean.replaceAll(",", "") : clean.replace(",", ".");
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(number) ? Number(number) : NaN;
}

export function readDate(value: unknown): string {
  if (blank(value)) return "";
  const text = normalizeDigits(String(value).trim());
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(text)) * 86400000);
    return date.toISOString().slice(0, 10);
  }
  const yearFirst = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T ])/i.exec(text);
  const local = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:$| )/.exec(text);
  if (!yearFirst && !local) return "";
  const [, year, month, day] = yearFirst ?? ["", local![3], Number(local![2]) > 12 ? local![1] : local![2], Number(local![2]) > 12 ? local![2] : local![1]];
  const iso = dateKey(+year, +month, +day);
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : "";
}

export type Profile = { field: Field; blanks: number; distinct: number; min: Cell; max: Cell; samples: Cell[] };
function profile(field: Field, rows: Row[]): Profile {
  const values = rows.flatMap(({ values }) => values[field] == null ? [] : [values[field]!]);
  const unique = [...new Set(values)];
  const ordered = (fields[field].kind === "number" || fields[field].kind === "date")
    ? [...unique].sort((a, b) => typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b))) : [];
  return { field, blanks: rows.length - values.length, distinct: unique.length, min: ordered[0] ?? null, max: ordered.at(-1) ?? null, samples: unique.slice(0, 3) };
}

const numericScore = (field: Field) => {
  const name = fields[field].label.toLowerCase();
  return 4 * Number(/amount|total|value/.test(name)) + 2 * Number(/amount|cost|value/.test(name)) +
    Number(/quantity|units|count/.test(name)) + 3 * Number(/freight|shipping/.test(name)) - 4 * Number(/cost/.test(name));
};
function scoreDimension(item: Profile, rowCount: number, primary: boolean) {
  const n = item.distinct;
  const name = fields[item.field].label.toLowerCase();
  const keyword = 3.2 * Number(/location/.test(name)) + 3 * Number(/brand|company/.test(name)) + 2.5 * Number(/type|status/.test(name));
  const breadth = n >= 3 && n <= 15 ? 2 : n >= 16 && n <= 30 ? 1 : n === 2 ? .3 : -1;
  return keyword + breadth + (primary && n >= 3 ? .5 : 0) - (rowCount - item.blanks < .8 * rowCount ? 2 : 0);
}

export function buildDataset(shipments: Shipment[], dateOverride?: Field, measureOverride?: Measure) {
  const audit: Counts = { spaces: 0, casing: 0, numbers: 0, dates: 0, invalidNumbers: 0, invalidDates: 0 };
  const cases = new Map<string, string>();
  const datedShipments = shipments.filter((shipment) => readDate(shipment.eta));
  const rawRows = datedShipments.map((shipment): Row => {
    const values = {} as Record<Field, Cell>;
    for (const field of fieldKeys) {
      const descriptor = fields[field];
      const source = descriptor.read(shipment);
      if (blank(source)) { values[field] = null; continue; }
      if (descriptor.kind === "number") {
        const number = typeof source === "number" ? source : parseNumber(String(source));
        if (Number.isFinite(number) && typeof source === "string") audit.numbers++;
        if (!Number.isFinite(number)) audit.invalidNumbers++;
        values[field] = Number.isFinite(number) ? number : null;
      } else if (descriptor.kind === "date") {
        const date = readDate(source);
        if (!date) audit.invalidDates++;
        if (date && date !== source) audit.dates++;
        values[field] = date || null;
      } else {
        const text = tidy(String(source));
        if (text !== source) audit.spaces++;
        const key = `${field}:${text.toLowerCase()}`;
        const canonical = descriptor.kind === "id" ? text : cases.get(key) ?? text;
        if (canonical !== text) audit.casing++;
        cases.set(key, canonical);
        values[field] = canonical;
      }
    }
    return { shipment, values, day: "" };
  });
  const profiles = fieldKeys.map((field) => profile(field, rawRows));
  const dateCandidates = profiles.filter(({ field, distinct }) => fields[field].kind === "date" && distinct);
  const dateField = dateOverride ?? [...dateCandidates].sort((a, b) => {
    const score = (item: Profile) => 1 + (rawRows.length - item.blanks) / (rawRows.length + 1) - (/discharge|closure/.test(fields[item.field].label) ? 3 : 0);
    return score(b) - score(a);
  })[0]?.field;
  const rows = rawRows.map((row) => ({ ...row, day: dateField ? String(row.values[dateField] ?? "") : "" }));
  const numberFields = profiles.filter(({ field, distinct }) => fields[field].kind === "number" && distinct).map(({ field }) => field);
  const main = measureOverride ?? [...numberFields].sort((a, b) => numericScore(b) - numericScore(a))[0] ?? "records";
  const negative = numberFields.find((field) => field !== main && /cost/.test(fields[field].label));
  const secondary = [...numberFields].filter((field) => field !== main && field !== negative).sort((a, b) => numericScore(b) - numericScore(a))[0];
  const other = numberFields.find((field) => field !== main && field !== negative && field !== secondary);
  const categories = profiles.filter(({ field, distinct }) => fields[field].kind === "category" && distinct >= 2 && distinct <= 60);
  const first = [...categories].sort((a, b) => scoreDimension(b, rows.length, true) - scoreDimension(a, rows.length, true))[0]?.field;
  const second = [...categories].filter(({ field }) => field !== first).sort((a, b) => scoreDimension(b, rows.length, false) - scoreDimension(a, rows.length, false))[0]?.field;
  const share = [...categories].filter(({ field, distinct }) => field !== first && distinct <= 8).sort((a, b) => {
    const score = (item: Profile) => item.distinct - scoreDimension(item, rows.length, false) / 10 + (item.field === second ? .5 : 0);
    return score(a) - score(b);
  })[0]?.field ?? second ?? first;
  const detail = [...profiles].filter(({ field, distinct }) => field !== first && distinct >= 5 && ["category","item"].includes(fields[field].kind))
    .sort((a, b) => Number(fields[b.field].kind === "item") - Number(fields[a.field].kind === "item") || b.distinct - a.distinct)[0]?.field ?? second ?? first;
  const numericValues = main === "records" ? rows.map(() => 1) : rows.flatMap(({ values }) =>
    typeof values[main] === "number" ? [values[main] as number] : []).sort((a,b) => a-b);
  const bands = numericValues.length >= 5 ? [.2,.4,.6,.8].map((fraction) => quartile(numericValues,fraction)) : [];
  const periods = buildPeriods(rows);
  return { rows, profiles, audit, dateField, dateCandidates, main, secondary, negative, other, first, second, share, detail, periods, bands };
}

export type Dataset = ReturnType<typeof buildDataset>;
type Mode = "year" | "quarter" | "month" | "all";
export function periodOf(day: string, mode: Mode) {
  if (!day || mode === "all") return "";
  if (mode === "year") return day.slice(0,4);
  if (mode === "month") return day.slice(0,7);
  return `${day.slice(0,4)}-Q${Math.ceil(Number(day.slice(5,7)) / 3)}`;
}
const subPeriod = (day: string, mode: Mode) => mode === "month" ? Number(day.slice(8,10))
  : mode === "quarter" ? (Number(day.slice(5,7)) - 1) % 3 + 1 : Number(day.slice(5,7));

function buildPeriods(rows: Row[]) {
  const dates = rows.flatMap(({ day }) => day ? [day] : []).sort();
  const years = new Set(dates.map((day) => periodOf(day, "year")));
  const quarters = new Set(dates.map((day) => periodOf(day, "quarter")));
  const months = new Set(dates.map((day) => periodOf(day, "month")));
  const mode: Mode = years.size >= 2 ? "year" : quarters.size >= 2 ? "quarter" : months.size >= 2 ? "month" : "all";
  const choices = [...(mode === "year" ? years : mode === "quarter" ? quarters : mode === "month" ? months : [])].sort();
  const latest = choices.at(-1) ?? "";
  const prior = choices.at(-2) ?? "";
  const coverage = (period: string) => new Set(dates.filter((day) => periodOf(day, mode) === period).map((day) => subPeriod(day, mode))).size;
  const initial = mode === "year" && choices.length >= 3 && coverage(latest) < 3 && coverage(prior) >= 6 ? prior : latest;
  return { dates, mode, choices, initial };
}

export const changeRatio = (current: number, prior: number) => prior ? (current - prior) / Math.abs(prior) : null;
const measureValue = (row: Row, measure: Measure) => measure === "records" ? 1 : typeof row.values[measure] === "number" ? row.values[measure] as number : 0;
const total = (rows: Row[], measure: Measure) => rows.reduce((sum, row) => sum + measureValue(row, measure), 0);
const labelOf = (row: Row, field?: Field) => field ? String(row.values[field] ?? "") : "";

function grouped(rows: Row[], key: (row: Row) => string, measure: Measure) {
  const groups = new Map<string, { label: string; value: number; rows: Row[] }>();
  for (const row of rows) {
    const label = key(row);
    const entry = groups.get(label) ?? { label, value: 0, rows: [] };
    entry.value += measureValue(row, measure);
    entry.rows.push(row);
    groups.set(label, entry);
  }
  return [...groups.values()];
}

export type Selection = Partial<Record<Field, string[]>>;
export function selectRows(rows: Row[], selection: Selection): Row[] {
  return rows.filter((row) => Object.entries(selection).every(([field, choices]) => !choices?.length || choices.includes(labelOf(row, field as Field))));
}

type KPI = { name: string; measure?: Measure; kind: "sum" | "average" | "distinct" | "share"; field?: Field; polarity: number };
function planKPIs(data: Dataset): KPI[] {
  const definitions: KPI[] = [];
  function add(name: string, kind: KPI["kind"], polarity: number, measure?: Measure, field?: Field) {
    if (definitions.length < 6) definitions.push({ name, kind, polarity, measure, field });
  }
  add("main", "sum", data.main === "fund" ? -1 : 1, data.main);
  if (data.secondary) add("secondary", "sum", 1, data.secondary);
  if (data.main !== "records") {
    add("records", "sum", 1, "records");
    add("average", "average", data.main === "fund" ? -1 : 1, data.main);
  }
  if (data.negative) add("negative", "sum", -1, data.negative);
  if (data.other) add("third", "sum", 1, data.other);
  if (data.first) {
    add("dimension", "distinct", 0, undefined, data.first);
    add("leading", "share", 0, data.main, data.first);
  }
  for (const field of new Set([data.detail, data.second].filter((field): field is Field => Boolean(field)))) {
    if (field !== data.first) add("dimension", "distinct", 0, undefined, field);
  }
  return definitions;
}

function kpiValue(rows: Row[], metric: KPI) {
  switch (metric.kind) {
    case "sum": return total(rows, metric.measure!);
    case "average": return rows.length ? total(rows, metric.measure!) / rows.length : null;
    case "distinct": return new Set(rows.map((row) => labelOf(row, metric.field))).size;
    case "share": {
      const groups = grouped(rows, (row) => labelOf(row, metric.field), metric.measure!);
      const sum = total(rows, metric.measure!);
      return sum > 0 ? Math.max(0, ...groups.map(({ value }) => value)) / sum : null;
    }
  }
}

export function dashboard(data: Dataset, selection: Selection, period: string, playbackUntil?: string) {
  const scoped = selectRows(data.rows, selection);
  const { choices, mode } = data.periods;
  const earlier = choices[choices.indexOf(period) - 1] ?? "";
  const selected = scoped.filter(({ day }) => (!period || periodOf(day, mode) === period) && (!playbackUntil || day && day <= playbackUntil));
  const prior = earlier ? scoped.filter(({ day }) => periodOf(day, mode) === earlier) : [];
  const previousSlots = new Set(prior.map(({ day }) => subPeriod(day, mode)));
  const matched = new Set(selected.map(({ day }) => subPeriod(day, mode)).filter((slot) => previousSlots.has(slot)));
  const current = matched.size ? selected.filter(({ day }) => matched.has(subPeriod(day, mode))) : [];
  const previous = matched.size ? prior.filter(({ day }) => matched.has(subPeriod(day, mode))) : [];
  const groupLabel = (row: Row, field?: Field) => {
    if (field) return labelOf(row,field);
    if (data.main !== "records" && row.values[data.main] == null) return "";
    const band = data.bands.findIndex((limit) => measureValue(row,data.main) <= limit);
    return `#band:${data.bands.length ? band < 0 ? 5 : band + 1 : 1}`;
  };
  const rank = (field: Field | undefined, measure: Measure) => grouped(selected, (row) => groupLabel(row,field), measure)
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const ranked = rank(data.first, data.main);
  const items = rank(data.detail, data.main);
  const share = rank(data.share, data.main);
  const secondary = rank(data.second, data.negative ?? data.secondary ?? "records");
  const trendKey = (row: Row) => mode === "month" ? row.day : row.day.slice(0,7);
  const trend = grouped(selected.filter(({ day }) => day), trendKey, data.main)
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((point) => ({ ...point, secondary: data.secondary ? total(point.rows,data.secondary) : undefined }));
  const snapshots = planKPIs(data).map((metric) => {
    const compare = metric.kind === "sum" || metric.kind === "average";
    const now = compare ? kpiValue(current, metric) : null;
    const past = compare ? kpiValue(previous, metric) : null;
    return { ...metric, value: kpiValue(selected, metric), all: kpiValue(scoped, metric), now, past,
      change: matched.size && now != null && past != null ? changeRatio(now, past) : null,
      points: trend.map(({ rows }) => kpiValue(rows, metric) ?? 0) };
  });
  const totalValue = total(selected, data.main);
  const firstShare = totalValue > 0 ? ranked[0]?.value / totalValue : null;
  const count = ranked.length <= 5 ? 2 : 3;
  const concentration = totalValue > 0 && ranked.length > count ? ranked.slice(0,count).reduce((sum, { value }) => sum + value, 0) / totalValue : null;
  const compareTrend = [...matched].sort((a,b) => a-b).map((slot) => ({
    label: String(slot), value: total(current.filter(({ day }) => subPeriod(day, mode) === slot), data.main),
    previous: total(previous.filter(({ day }) => subPeriod(day, mode) === slot), data.main),
  }));
  const heat = ranked.filter(({ label }) => label).slice(0, 8).map(({ label, rows }) => {
    const perPeriod = new Map(grouped(rows.filter(({day}) => day), trendKey, data.main).map(({label,value}) => [label,value]));
    return { label, values: trend.map((point) => perPeriod.get(point.label) ?? 0) };
  });
  return { scoped, selected, earlier, matched: matched.size, totalValue, snapshots, ranked, items, share, secondary, trend, compareTrend, heat, firstShare, concentration, count };
}
export type Dashboard = ReturnType<typeof dashboard>;

function quartile(values: number[], fraction: number) {
  const index = (values.length - 1) * fraction;
  const low = Math.floor(index);
  return values[low] + (values[Math.ceil(index)] - values[low]) * (index - low);
}
export function quality(data: Dataset) {
  const values = data.main === "records" ? [] : data.rows.flatMap(({ values }) => {
    const value = values[data.main as Field];
    return typeof value === "number" ? [value] : [];
  }).sort((a,b) => a-b);
  const q1 = values.length >= 8 ? quartile(values,.25) : 0;
  const q3 = values.length >= 8 ? quartile(values,.75) : 0;
  const duplicated = new Set<string>();
  const references = new Set<string>();
  const parents = new Map<string, Set<string>>();
  for (const row of data.rows) {
    const child = labelOf(row, data.detail);
    const parent = labelOf(row, data.first);
    if (data.detail && data.detail !== data.first && child && parent) {
      const links = parents.get(child) ?? new Set();
      links.add(parent);
      parents.set(child, links);
    }
  }
  const hierarchy = data.rows.filter((row) => (parents.get(labelOf(row,data.detail))?.size ?? 0) > 1).length;
  const totals = { duplicate: 0, duplicateId: 0, negative: 0, blankKey: 0, outlier: 0, hierarchy: hierarchy <= .1 * data.rows.length ? hierarchy : 0 };
  const flagged = data.rows.flatMap((row) => {
    const keys: (keyof typeof totals)[] = [];
    const signature = JSON.stringify(fieldKeys.map((field) => row.values[field]));
    if (duplicated.has(signature)) keys.push("duplicate");
    duplicated.add(signature);
    const id = labelOf(row, "id");
    if (id && references.has(id)) keys.push("duplicateId");
    if (id) references.add(id);
    const value = measureValue(row, data.main);
    if (value < 0) keys.push("negative");
    if ((data.main !== "records" && row.values[data.main] == null) || (data.first && !labelOf(row,data.first))) keys.push("blankKey");
    if (q3 > q1 && value > q3 + 3 * (q3 - q1)) keys.push("outlier");
    if (totals.hierarchy && (parents.get(labelOf(row,data.detail))?.size ?? 0) > 1) keys.push("hierarchy");
    for (const key of keys) if (key !== "hierarchy") totals[key]++;
    return keys.length ? [{ row, keys }] : [];
  });
  const last = data.periods.dates.at(-1);
  const partial = last && new Date(Date.parse(last) + 86400000).getUTCDate() !== 1 ? last : undefined;
  return { totals, flagged, partial };
}
