import { calculateEstimatedFund, type EstimatedFundInputs } from "./estimated-fund";

const qar = new Intl.NumberFormat("en-QA", { style: "currency", currency: "QAR" });

export function EstimatedFundSummary({ inputs }: { inputs: EstimatedFundInputs }) {
  const result = calculateEstimatedFund(inputs);

  return (
    <section className="fund-summary" aria-label="Estimated Fund">
      <h3>Estimated Fund</h3>
      {result ? (
        <dl>
          <div><dt>Total QAR CIF</dt><dd>{qar.format(result.cif)}</dd></div>
          <div><dt>Customs Duty (5%)</dt><dd>{qar.format(result.duty)}</dd></div>
          {result.fees.map((fee) => <div key={fee.label}><dt>{fee.label}</dt><dd>{qar.format(fee.amount)}</dd></div>)}
          <div><dt>Estimated Total</dt><dd><strong>{qar.format(result.total)}</strong></dd></div>
        </dl>
      ) : (
        <p>Enter the invoice value in USD, then add the vehicle quantity or freight unit count where applicable.</p>
      )}
    </section>
  );
}
