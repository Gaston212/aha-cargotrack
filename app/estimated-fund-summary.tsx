import { calculateEstimatedFund, type EstimatedFundInputs } from "./estimated-fund";

import { formatShipmentAmount } from "./shipment-amount-input";
import { calculateRegisterFinance, shipmentFinance } from "./shipment-finance";
const qar = new Intl.NumberFormat("en-QA", { style: "currency", currency: "QAR" });

export function EstimatedFundSummary({ inputs }: { inputs: EstimatedFundInputs }) {
  const result = calculateEstimatedFund(inputs);
  const { invoiceTotal } = calculateRegisterFinance(inputs);
  const { currency } = shipmentFinance(inputs);
  return <section className="fund-estimate" aria-label="Estimated Fund">
    <p className="invoice-sum">Total invoice value · <strong>{invoiceTotal == null ? "—" : `${formatShipmentAmount(invoiceTotal)} ${currency}`}</strong></p>
    <dl className="fund-totals">
      <div><dt>Total QAR CIF</dt><dd>{result ? qar.format(result.cif) : "—"}</dd></div>
      <div><dt>Customs Duty (5%)</dt><dd>{result ? qar.format(result.duty) : "—"}</dd></div>
      <div><dt>Estimated Fund</dt><dd>{result ? qar.format(result.total) : "—"}</dd></div>
    </dl>
    <details className="fund-summary shipment-disclosure">
      <summary className="detail-button">Cost breakdown</summary>
      {result ? <dl>{result.fees.map((fee) => <div key={fee.label}><dt>{fee.label}</dt><dd>{qar.format(fee.amount)}</dd></div>)}</dl>
        : <p>Enter the invoice value, Incoterm and exchange rate. FOB also requires the freight amount.</p>}
    </details>
  </section>;
}
