import { calculateEstimatedFund } from "./estimated-fund";
import { isDischarged, modelSuggestions, shipmentContainerCount, shipmentImportMissing, shipmentStates, type Shipment } from "./shipments";

export const metrics = {
  discharges: { label: "Actual discharges", unit: "shipments" },
  vehicles: { label: "Vehicle volume", unit: "vehicles" },
  packages: { label: "Spare parts", unit: "packages" },
  containers: { label: "Container volume", unit: "containers" },
  invoices: { label: "Invoice value", unit: "USD" },
  fund: { label: "Estimated fund", unit: "QAR" },
} as const;
export type Metric = keyof typeof metrics;
export type Metrics = Record<Metric, number>;
export const metricKeys = Object.keys(metrics) as Metric[];
export const count = (value: number) => value.toLocaleString("en-GB", { maximumFractionDigits: 0 });
export const amount = (value: number) => value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const quantity = (shipment: Shipment) => shipment.cargoQuantity ?? 0;
export const percent = (value: number) => new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 }).format(value);
export const metricLabel = (key: Metric, value: number) => key === "invoices" || key === "fund" ? `${metrics[key].unit} ${amount(value)}` : count(value);
const emptyTotals = (): Metrics => ({ discharges: 0, vehicles: 0, packages: 0, containers: 0, invoices: 0, fund: 0 });

const isoDay = /^\d{4}-\d{2}-\d{2}$/;
function validDay(value?: string): value is string {
  if (!value || !isoDay.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const within = (value: string | undefined, start: string, end: string) => validDay(value) && value >= start && value <= end;
const clean = (value = "") => value.trim().replace(/\s+/g, " ");

export function vehicleEntries(shipment: Shipment) {
  if (shipment.vehicleModels?.length) return shipment.vehicleModels.map(({ model, quantity }) => ({
    model: modelSuggestions(model)[0] || clean(model) || "Unspecified model", quantity,
  }));
  const names = modelSuggestions(shipment.model);
  return [{ model: names.length > 1 ? names.join(" + ") : names[0] || "Unspecified model", quantity: quantity(shipment) }];
}

function shipmentMeasures(shipment: Shipment): Metrics {
  return {
    discharges: 1,
    vehicles: shipment.cargo === "Vehicles" ? vehicleEntries(shipment).reduce((sum, entry) => sum + entry.quantity, 0) : 0,
    packages: shipment.cargo === "Spare Parts" ? quantity(shipment) : 0,
    containers: (shipment.shipmentMode ?? "Container") === "Container" ? shipmentContainerCount(shipment) : 0,
    invoices: shipment.invoiceAmountUsd ?? 0,
    fund: calculateEstimatedFund(shipment)?.total ?? 0,
  };
}

function addTotals(target: Metrics, values: Metrics) {
  for (const key of metricKeys) target[key] += values[key];
}

export const filters = {
  brand: { label: "Brand", field: (shipment: Shipment) => clean(shipment.brand) || "Unspecified brand" },
  carrier: { label: "Carrier", field: (shipment: Shipment) => clean(shipment.carrier) || "Unspecified carrier" },
  cargo: { label: "Cargo", field: (shipment: Shipment) => clean(shipment.cargo) || "Unspecified cargo" },
  mode: { label: "Shipment mode", field: (shipment: Shipment) => shipment.shipmentMode ?? "Container" },
  status: { label: "Status", field: (shipment: Shipment) => shipmentStates[shipment.state] },
} as const;

export type Dimension = keyof typeof filters;
export const filterKeys = Object.keys(filters) as Dimension[];
export type SelectedFilters = Partial<Record<Dimension, string>>;
export function filterShipments(shipments: Shipment[], selected: SelectedFilters) {
  return shipments.filter((shipment) => filterKeys.every((key) =>
    !selected[key] || selected[key] === filters[key].field(shipment).toLocaleLowerCase("en")));
}
export function filterOptions(shipments: Shipment[], key: Dimension) {
  const values = new Map<string, string>();
  for (const shipment of shipments) {
    const label = filters[key].field(shipment);
    values.set(label.toLocaleLowerCase("en"), label);
  }
  return [...values].sort((a, b) => a[1].localeCompare(b[1]));
}

export function preferredDimension(shipments: Shipment[]): Dimension {
  return filterKeys.find((key) => {
    const distinct = filterOptions(shipments, key).filter(([, label]) => !label.startsWith("Unspecified")).length;
    return distinct >= 2 && distinct <= 30;
  }) ?? "brand";
}

function groupMeasures(records: { shipment: Shipment; values: Metrics }[], label: (shipment: Shipment) => string) {
  const grouped = new Map<string, { label: string; values: Metrics; shipments: Shipment[] }>();
  for (const { shipment, values } of records) {
    const name = label(shipment);
    const key = name.toLocaleLowerCase("en");
    const group = grouped.get(key) ?? { label: name, values: emptyTotals(), shipments: [] };
    addTotals(group.values, values);
    group.shipments.push(shipment);
    grouped.set(key, group);
  }
  return [...grouped.values()];
}

export function analyticsForPeriod(shipments: Shipment[], start: string, end: string, today: string) {
  const discharged = shipments.filter((shipment) => within(shipment.dischargedOn, start, end))
    .sort((a, b) => a.dischargedOn!.localeCompare(b.dischargedOn!));
  const records = discharged.map((shipment) => ({ shipment, values: shipmentMeasures(shipment) }));
  const totals = { ...emptyTotals(), missingInvoices: 0, missingEstimates: 0 };
  const groups = new Map<string, Map<string, { shipment: Shipment; quantity: number }[]>>();
  for (const { shipment, values } of records) {
    addTotals(totals, values);
    if (!shipment.invoiceAmountUsd) totals.missingInvoices++;
    if (!values.fund) totals.missingEstimates++;
    if (shipment.cargo !== "Vehicles") continue;
    const brand = filters.brand.field(shipment);
    const brandKey = [...groups.keys()].find((name) => name.toLowerCase() === brand.toLowerCase()) ?? brand;
    const models = groups.get(brandKey) ?? new Map();
    for (const entry of vehicleEntries(shipment)) {
      const modelKey = [...models.keys()].find((name) => name.toLowerCase() === entry.model.toLowerCase()) ?? entry.model;
      models.set(modelKey, [...(models.get(modelKey) ?? []), { shipment, quantity: entry.quantity }]);
    }
    groups.set(brandKey, models);
  }

  const time = groupMeasures(records, (shipment) => shipment.dischargedOn!.slice(0, 7));
  const months = new Map(time.map(({ label, values }) => [label, values.discharges]));
  const events = {
    clearances: shipments.filter((shipment) => within(shipment.clearedOn, start, end)).length,
    deliveries: shipments.filter((shipment) => within(shipment.deliveredOn, start, end)).length,
    closures: shipments.filter((shipment) => within(shipment.closedOn, start, end)).length,
  };
  const transit = shipments.filter((shipment) => shipment.state === "transit");
  const forecast = transit.filter((shipment) => within(shipment.eta, start, end) && shipment.eta >= today)
    .sort((a, b) => a.eta.localeCompare(b.eta));
  const followUp = transit.filter((shipment) => !validDay(shipment.eta) || (shipment.eta < today && within(shipment.eta, start, end)));
  return { discharged, records, totals, groups, months, events, time, forecast, followUp };
}

export type AnalyticsReport = ReturnType<typeof analyticsForPeriod>;
export function rankedGroups(report: AnalyticsReport, by: Dimension, metric: Metric) {
  return groupMeasures(report.records, filters[by].field).sort((a, b) =>
    b.values[metric] - a.values[metric] || a.label.localeCompare(b.label));
}

export function analyticsYears(shipments: Shipment[]) {
  return [...new Set(shipments.flatMap(({ dischargedOn, eta }) =>
    [dischargedOn, eta].filter(validDay).map((date) => date.slice(0, 4))))].sort().reverse();
}

export function defaultAnalyticsYear(shipments: Shipment[]) {
  const covered = new Map<string, Set<string>>();
  for (const { dischargedOn } of shipments) {
    if (!validDay(dischargedOn)) continue;
    const year = dischargedOn.slice(0, 4);
    const months = covered.get(year) ?? new Set();
    months.add(dischargedOn.slice(5, 7));
    covered.set(year, months);
  }
  const [latest, previous] = [...covered.keys()].sort().reverse();
  return latest && previous && covered.get(latest)!.size < 3 && covered.get(previous)!.size >= 6 ? previous : latest ?? "";
}

export function reportDates(today: string, latestEta: string, year: string, from: string, to: string) {
  return year
    ? { start: `${year}-01-01`, end: `${year}-12-31` }
    : { start: from || (today ? `${today.slice(0, 4)}-01-01` : ""), end: to || (latestEta > today ? latestEta : today) };
}

function shiftYear(date: string, shift: number) {
  const [year, month, day] = date.split("-").map(Number);
  const endOfMonth = new Date(Date.UTC(year + shift, month, 0)).getUTCDate();
  return `${year + shift}-${String(month).padStart(2, "0")}-${String(Math.min(day, endOfMonth)).padStart(2, "0")}`;
}

export function changeRatio(current: number, previous: number) {
  return previous === 0 ? null : (current - previous) / Math.abs(previous);
}

export function matchedComparison(report: AnalyticsReport, shipments: Shipment[], start: string, end: string, today: string, year: string, previousYear?: string) {
  const shift = year && previousYear ? Number(previousYear) - Number(year) : -1;
  const compareStart = shiftYear(start, shift);
  const compareEnd = shiftYear(end, shift);
  const prior = analyticsForPeriod(shipments, compareStart, compareEnd, today);
  const priorMonths = new Map(prior.time.map((item) => [item.label, item.values]));
  const current = emptyTotals();
  const previous = emptyTotals();
  const months: string[] = [];
  const timeline = report.time.map(({ label, values }) => {
    const match = priorMonths.get(shiftYear(`${label}-01`, shift).slice(0, 7));
    if (match) {
      months.push(label);
      addTotals(current, values);
      addTotals(previous, match);
    }
    return { label, values, previous: match };
  });
  return { current, previous, months, timeline, compareStart, compareEnd };
}
export type Comparison = ReturnType<typeof matchedComparison>;

function quantile(sorted: number[], portion: number) {
  const rank = (sorted.length - 1) * portion;
  const lower = Math.floor(rank);
  return sorted[lower] + (sorted[Math.ceil(rank)] - sorted[lower]) * (rank - lower);
}

export function analyticsQuality(shipments: Shipment[], start: string, end: string, metric: Metric) {
  const inScope = shipments.filter((shipment) => {
    if (validDay(shipment.dischargedOn)) return within(shipment.dischargedOn, start, end);
    if (validDay(shipment.eta)) return within(shipment.eta, start, end);
    return true;
  });
  const issueRows = new Map<string, { shipment: Shipment; issues: string[] }>();
  function flag(shipment: Shipment, issue: string) {
    const row = issueRows.get(shipment.reference) ?? { shipment, issues: [] };
    row.issues.push(issue);
    issueRows.set(shipment.reference, row);
  }

  const references = new Map<string, Shipment[]>();
  const observations: { shipment: Shipment; value: number }[] = [];
  for (const shipment of inScope) {
    shipmentImportMissing(shipment).forEach((issue) => flag(shipment, `Missing ${issue}`));
    if (shipment.state === "transit" && !shipment.eta) flag(shipment, "Missing Qatar ETA");
    if (shipment.eta && !validDay(shipment.eta)) flag(shipment, "Invalid Qatar ETA");
    if (shipment.dischargedOn && !validDay(shipment.dischargedOn)) flag(shipment, "Invalid discharge date");
    if (isDischarged(shipment.state) && !shipment.invoiceAmountUsd) flag(shipment, "Missing invoice value");
    if (isDischarged(shipment.state) && !shipment.billOfLading?.trim()) flag(shipment, "Missing B/L number");
    if (!shipment.carrier?.trim()) flag(shipment, "Missing carrier");
    if ((shipment.invoiceAmountUsd ?? 0) < 0) flag(shipment, "Negative invoice value");
    if ((shipment.cargoQuantity ?? 0) < 0) flag(shipment, "Negative cargo quantity");
    if (!shipment.originalDocumentsReceived && shipment.state !== "closed" && shipment.state !== "delivered") flag(shipment, "Original documents not received");
    if (shipment.billOfLading?.trim() && shipment.cargoQuantity != null) {
      const key = `${shipment.billOfLading.toUpperCase().replace(/\s/g, "")}:${shipment.cargoQuantity}`;
      references.set(key, [...(references.get(key) ?? []), shipment]);
    }
    if (within(shipment.dischargedOn, start, end)) {
      const value = shipmentMeasures(shipment)[metric];
      if (value > 0) observations.push({ shipment, value });
    }
  }

  const duplicateGroups = [...references.values()].filter((group) => group.length > 1);
  duplicateGroups.forEach((group) => group.forEach((shipment) => flag(shipment, "Repeated B/L and quantity")));
  const sorted = observations.map(({ value }) => value).sort((a, b) => a - b);
  const upper = sorted.length >= 4 ? quantile(sorted, .75) : 0;
  const limit = upper + 3 * (upper - (sorted.length >= 4 ? quantile(sorted, .25) : 0));
  const outliers = sorted.length >= 4 ? observations.filter(({ value }) => value > limit) : [];
  outliers.forEach(({ shipment }) => flag(shipment, `Unusually high ${metrics[metric].label.toLowerCase()}`));
  return { scanned: inScope.length, rows: [...issueRows.values()], duplicates: duplicateGroups.length, outliers: outliers.length, observations: observations.length };
}
