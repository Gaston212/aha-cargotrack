import { calculateEstimatedFund } from "./estimated-fund";
import { amount, changeRatio, percent, quantity, type AnalyticsReport, type Comparison } from "./analytics-data";
import { shipmentStates, shipmentTitle } from "./shipments";

export const audiences = { management: "Management", finance: "Finance", sales: "Sales" } as const;
export type Audience = keyof typeof audiences;

export async function exportReport(report: AnalyticsReport, start: string, end: string, today: string, audience: Audience, comparison: Comparison) {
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
  if (comparison.months.length) {
    const change = changeRatio(comparison.current.discharges, comparison.previous.discharges);
    table("Matched-month comparison", ["Measure", "Result"], [
      ["Months with actuals in both periods", comparison.months.length],
      ["Actual discharges in matching months", comparison.current.discharges],
      [`Earlier discharges | ${comparison.compareStart} to ${comparison.compareEnd}`, comparison.previous.discharges],
      ["Change", change === null ? "-" : percent(change)],
    ]);
  }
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
