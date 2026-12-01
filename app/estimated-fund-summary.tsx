import { calculateEstimatedFund, type EstimatedFundInputs } from "./estimated-fund";

const qar = new Intl.NumberFormat("en-QA", { style: "currency", currency: "QAR" });

export function EstimatedFundSummary({ inputs }: { inputs: EstimatedFundInputs }) {
  const result = calculateEstimatedFund(inputs);
  if (!result) return <section className="fund-summary">
    <h3>Estimated Fund</h3>
    <p>Enter the invoice value in USD, then add the vehicle quantity or freight unit count where applicable.</p>
  </section>;

  return <section className="fund-estimate" aria-label="Estimated Fund">
    <dl className="fund-totals">
      <div><dt>Total QAR CIF</dt><dd>{qar.format(result.cif)}</dd></div>
      <div><dt>Customs Duty (5%)</dt><dd>{qar.format(result.duty)}</dd></div>
      <div><dt>Estimated Fund</dt><dd>{qar.format(result.total)}</dd></div>
    </dl>
    <details className="fund-summary">
      <summary>Cost breakdown</summary>
      <dl>{result.fees.map((fee) => <div key={fee.label}><dt>{fee.label}</dt><dd>{qar.format(fee.amount)}</dd></div>)}</dl>
    </details>
  </section>;
}
