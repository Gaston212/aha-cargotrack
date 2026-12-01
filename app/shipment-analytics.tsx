"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { PageHeading } from "./shiptrack-ui";
import { calculateEstimatedFund } from "./estimated-fund";
import { formatShipmentDate, shipmentContainerCount, shipmentStates, shipmentTitle, type Shipment } from "./shipments";

const amount = (value: number) => value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantity = (shipment: Shipment) => shipment.cargoQuantity ?? 0;
const audiences = { management: "Management", finance: "Finance", sales: "Sales" } as const;
type Audience = keyof typeof audiences;

export function reportDates(today: string, latestEta: string, year: string, from: string, to: string) {
  return year
    ? { start: `${year}-01-01`, end: `${year}-12-31` }
    : { start: from || (today ? `${today.slice(0, 4)}-01-01` : ""), end: to || latestEta || today };
}

export function analyticsForPeriod(shipments: Shipment[], start: string, end: string, today: string) {
  const inPeriod = (value?: string) => Boolean(value && value >= start && value <= end);
  const discharged = shipments.filter((shipment) => inPeriod(shipment.dischargedOn)).sort((a, b) => a.dischargedOn!.localeCompare(b.dischargedOn!));
  const groups = new Map<string, Map<string, { shipment: Shipment; quantity: number }[]>>();
  const months = new Map<string, number>();
  const totals = { vehicles: 0, packages: 0, containers: 0, invoices: 0, fund: 0, missingInvoices: 0, missingEstimates: 0 };
  for (const shipment of discharged) {
    const month = shipment.dischargedOn!.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + 1);
    if (shipment.cargo === "Vehicles") {
      const brand = shipment.brand || "Unspecified brand";
      const entries = shipment.vehicleModels?.length ? shipment.vehicleModels
        : [{ model: shipment.model || "Unspecified model", quantity: quantity(shipment) }];
      const models = groups.get(brand) ?? new Map();
      for (const entry of entries) {
        models.set(entry.model, [...(models.get(entry.model) ?? []), { shipment, quantity: entry.quantity }]);
        totals.vehicles += entry.quantity;
      }
      groups.set(brand, models);
    } else if (shipment.cargo === "Spare Parts") {
      totals.packages += quantity(shipment);
    }
    if ((shipment.shipmentMode ?? "Container") === "Container") totals.containers += shipmentContainerCount(shipment);
    totals.invoices += shipment.invoiceAmountUsd ?? 0;
    const estimate = calculateEstimatedFund(shipment);
    if (!shipment.invoiceAmountUsd) totals.missingInvoices++;
    if (!estimate) totals.missingEstimates++;
    totals.fund += estimate?.total ?? 0;
  }
  const events = {
    clearances: shipments.filter((shipment) => inPeriod(shipment.clearedOn)).length,
    deliveries: shipments.filter((shipment) => inPeriod(shipment.deliveredOn)).length,
    closures: shipments.filter((shipment) => inPeriod(shipment.closedOn)).length,
  };
  const transit = shipments.filter((shipment) => shipment.state === "transit");
  const forecast = transit.filter((shipment) => shipment.eta && shipment.eta >= today && inPeriod(shipment.eta))
    .sort((a, b) => a.eta.localeCompare(b.eta));
  const followUp = transit.filter((shipment) => !shipment.eta || shipment.eta < today);
  return { discharged, groups, months, totals, events, forecast, followUp };
}

async function exportReport(report: ReturnType<typeof analyticsForPeriod>, start: string, end: string, today: string, audience: Audience) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  let y = 34;
  doc.setFillColor(13, 36, 56);
  doc.rect(0, 0, width, 25, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(`AHA CargoTrack | ${audiences[audience]} Report`, 14, 16);
  doc.setTextColor(21, 38, 54);
  doc.setFontSize(10);
  doc.text(`Reporting period  ${start} to ${end}    |    Generated ${today} (Qatar)`, 14, y);
  y += 6;
  doc.text("Qatar inbound shipments | Actual volume uses recorded discharge dates.", 14, y);
  y += 9;

  function table(title: string, head: string[], body: (string | number)[][]) {
    if (y > 250) { doc.addPage(); y = 20; }
    doc.setFontSize(12); doc.setFont("helvetica", "bold"); doc.text(title, 14, y);
    autoTable(doc, {
      startY: y + 4, margin: { top: 19, bottom: 16 },
      head: [head], body: body.length ? body : [["No records for this period"]],
      theme: "striped", headStyles: { fillColor: [13, 67, 75], textColor: 255 },
      styles: { fontSize: 8, overflow: "linebreak", cellPadding: 3 },
    });
    y = ((doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 12;
  }

  const { totals, discharged, events } = report;
  table("Executive Summary", ["Measure", "Result"], [
    ["Actual discharges", discharged.length], ["Vehicles", totals.vehicles], ["Spare parts packages", totals.packages],
    ["Containers", totals.containers], ["Upcoming in-transit shipments", report.forecast.length],
    ...(audience === "sales" ? [] : [
      ["Commercial invoices (USD)", amount(totals.invoices)], ["Estimated fund (QAR)", amount(totals.fund)],
      ["Discharges with missing invoice values", totals.missingInvoices], ["Discharges without an estimate", totals.missingEstimates],
    ]),
  ]);
  if (report.months.size) {
    if (y + report.months.size * 9 > 260) { doc.addPage(); y = 20; }
    doc.setFontSize(12); doc.text("Discharges by month", 14, y); y += 7;
    const max = Math.max(...report.months.values());
    for (const [month, total] of report.months) {
      if (y > 267) { doc.addPage(); y = 20; }
      doc.setFontSize(8); doc.text(month, 14, y + 3); doc.setFillColor(8, 111, 101);
      doc.roundedRect(44, y - 1, 100 * total / max, 5, 1, 1, "F");
      doc.text(String(total), 150, y + 3); y += 8;
    }
    y += 6;
  }
  if (audience !== "sales") table("Operational events recorded in period", ["Event", "Shipments"],
    [["Discharges", discharged.length], ["Clearances", events.clearances], ["Deliveries", events.deliveries], ["Closures", events.closures]]);
  if (audience !== "finance") table("Vehicle quantities by brand and model", ["Brand", "Model", "Vehicles"],
    [...report.groups.entries()].flatMap(([brand, models]) => [...models.entries()].map(([model, rows]) => [
      brand, model, rows.reduce((sum, entry) => sum + entry.quantity, 0),
    ])));
  if (audience !== "finance") table("Forecast within report dates", ["Shipment", "Qatar ETA", "Mode", "Qty"],
    report.forecast.map((shipment) => [shipmentTitle(shipment), shipment.eta, shipment.shipmentMode ?? "Container", quantity(shipment)]));
  if (audience === "management") table(`ETA follow-ups as of ${today}`, ["Shipment", "Qatar ETA"],
    report.followUp.map((shipment) => [shipmentTitle(shipment), shipment.eta || "Pending"]));
  if (audience === "finance") table("Invoice and estimated cost register", ["Shipment / B/L", "Discharged", "Invoice no.", "Invoice USD", "CIF QAR", "Duty QAR", "Est. QAR"],
    discharged.map((shipment) => {
      const estimate = calculateEstimatedFund(shipment);
      return [`${shipmentTitle(shipment)} / ${shipment.billOfLading || "-"}`, shipment.dischargedOn ?? "",
        shipment.invoiceItems?.map((item) => item.number).filter(Boolean).join(", ") || "-",
        shipment.invoiceAmountUsd == null ? "-" : amount(shipment.invoiceAmountUsd),
        estimate ? amount(estimate.cif) : "-", estimate ? amount(estimate.duty) : "-", estimate ? amount(estimate.total) : "-"];
    }));
  else table("Shipment register | Actual discharges", ["Shipment / B/L", "Discharged", "Cargo / qty", "Status"],
    discharged.map((shipment) => [`${shipmentTitle(shipment)} / ${shipment.billOfLading || "-"}`, shipment.dischargedOn ?? "",
      `${shipment.cargo} / ${quantity(shipment)}`, shipmentStates[shipment.state]]));

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    doc.setFontSize(8);
    doc.setTextColor(79, 98, 116);
    doc.text(`AHA CargoTrack   |   ${start} - ${end}`, 14, 288);
    doc.text(`${page} / ${pageCount}`, width - 14, 288, { align: "right" });
  }
  doc.save(`AHA-CargoTrack-${audience}-${start}-to-${end}.pdf`);
}

export function ShipmentAnalytics({ shipments, today, onView }: { shipments: Shipment[]; today: string; onView: (shipment: Shipment) => void }) {
  const [year, setYear] = useState("");
  const [audience, setAudience] = useState<Audience>("management");
  const [startInput, setStart] = useState("");
  const [endInput, setEnd] = useState("");
  const [focus, setFocus] = useState<{ brand: string; model?: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState("");
  const latest = shipments.reduce((max, shipment) => shipment.state === "transit" && shipment.eta > max ? shipment.eta : max, "");
  const years = [...new Set([today, ...shipments.flatMap(({ dischargedOn, eta }) => [dischargedOn, eta])]
    .flatMap((date) => date ? [date.slice(0, 4)] : []))].sort().reverse();
  const { start, end } = reportDates(today, latest, year, startInput, endInput);
  const valid = Boolean(start && end && start <= end);
  const report = analyticsForPeriod(valid ? shipments : [], start, end, today);
  const { totals } = report;
  const dominantMonth = Math.max(1, ...report.months.values());
  const focused = focus && report.groups.get(focus.brand);
  const focusedEntries = focused ? (focus.model ? focused.get(focus.model) ?? [] : [...focused.values()].flat()) : [];
  const focusedRows = [...new Map(focusedEntries.map(({ shipment }) => [shipment.reference, shipment])).values()];

  return <>
    <PageHeading title="Shipment Analytics" />
    <section className="operations-panel analytics-controls">
      <label>Period<select value={year} onChange={(event) => { setYear(event.target.value); setFocus(null); }}>
        <option value="">Custom dates</option>
        {years.map((value) => <option key={value} value={value}>{value}</option>)}
      </select></label>
      {!year && <><label>From<input type="date" value={startInput} onChange={(event) => { setStart(event.target.value); setFocus(null); }} /></label>
      <label>To<input type="date" value={endInput} onChange={(event) => { setEnd(event.target.value); setFocus(null); }} /></label></>}
      <label>PDF audience<select value={audience} onChange={(event) => setAudience(event.target.value as Audience)}>
        {Object.entries(audiences).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select></label>
      <button type="button" className="detail-button save-eta intake-inline-button" disabled={!valid || exporting} onClick={async () => {
        setExporting(true); setMessage("");
        try { await exportReport(report, start, end, today, audience); }
        catch { setMessage("Could not generate the PDF. Try again."); }
        finally { setExporting(false); }
      }}><Download size={17} aria-hidden="true" /> {exporting ? "Preparing PDF…" : "Export PDF"}</button>
      <p>{valid ? `${formatShipmentDate(start)} to ${formatShipmentDate(end)}` : "Select an end date on or after the start date."}</p>
      {message && <p role="alert">{message}</p>}
    </section>
    {valid && <>
      <div className="portal-grid input-categories">
        {[["Actual Discharges", report.discharged.length], ["Vehicles", totals.vehicles], ["Spare Parts (PKG)", totals.packages],
          ["Containers", totals.containers], ["Invoices (USD)", amount(totals.invoices)], ["Estimated Fund (QAR)", amount(totals.fund)]].map(([label, value]) =>
          <section key={label} className="operations-panel analytics-stat"><p>{label}</p><strong>{value}</strong></section>)}
      </div>
      <section className="operations-panel input-categories analytics-chart-panel">
        <h2>Monthly Shipment Volume</h2>
        {report.months.size > 0 && <div className="analytics-chart" aria-label="Actual discharges by month">
          {[...report.months].map(([month, count]) => <div className="analytics-column" key={month}>
            <div className="analytics-column-track">
              <span style={{ "--chart-height": `${Math.round(count / dominantMonth * 100)}%` } as React.CSSProperties}>
                <strong>{count}</strong>
              </span>
            </div>
            <small>{month}</small>
          </div>)}
        </div>}
        {report.months.size === 0 && <p>No actual discharges in this period.</p>}
      </section>
      <div className="operations-panels input-categories">
        <section className="operations-panel">
          <h2>Vehicles by brand and model</h2>
          {[...report.groups].map(([brand, models]) => <div className="analytics-brand" key={brand}>
            <button type="button" className="shipment-title-button" onClick={() => setFocus({ brand })}>
              {brand} · {[...models.values()].flat().reduce((sum, entry) => sum + entry.quantity, 0)}
            </button>
            <ul>{[...models].map(([model, entries]) => <li key={model}><button type="button" className="shipment-title-button"
              onClick={() => setFocus({ brand, model })}>{model} · {entries.reduce((sum, entry) => sum + entry.quantity, 0)}</button></li>)}</ul>
          </div>)}
          {!report.groups.size && <p>No vehicle discharges in this period.</p>}
        </section>
        <section className="operations-panel">
          <h2>{focus ? [focus.brand, focus.model].filter(Boolean).join(" · ") : "Contributing shipments"}</h2>
          {focusedRows.map((shipment) => <button type="button" className="operations-row" key={shipment.reference}
            onClick={() => onView(shipment)}>{shipmentTitle(shipment)}</button>)}
          {!focusedRows.length && <p>Select a brand or model to see its shipments.</p>}
        </section>
      </div>
      <div className="operations-panels input-categories">
        <section className="operations-panel"><h2>Forecast</h2>
          {report.forecast.map((shipment) => <button type="button" className="operations-row" key={shipment.reference}
            onClick={() => onView(shipment)}><span>{shipmentTitle(shipment)}</span><small>{formatShipmentDate(shipment.eta)}</small></button>)}
          {!report.forecast.length && <p>No upcoming Qatar ETAs in the selected period.</p>}
        </section>
        <section className="operations-panel"><h2>ETA follow-ups</h2>
          {report.followUp.map((shipment) => <button type="button" className="operations-row" key={shipment.reference}
            onClick={() => onView(shipment)}><span>{shipmentTitle(shipment)}</span><small>{shipment.eta ? formatShipmentDate(shipment.eta) : "Qatar ETA pending"}</small></button>)}
          {!report.followUp.length && <p>No overdue or missing Qatar ETAs.</p>}
        </section>
      </div>
    </>}
  </>;
}
