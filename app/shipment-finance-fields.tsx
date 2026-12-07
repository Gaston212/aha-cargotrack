import { ShipmentAmountInput } from "./shipment-amount-input";
import { currencies, incoterms, type ShipmentFinance } from "./shipment-finance";

export const defaultFinance: ShipmentFinance = { currency: "USD", exchangeRate: 3.64, incoterm: "", freight: null, invoices: [] };

export function ShipmentFinanceFields({ value, onChange, section }: {
  section: "invoice" | "costs";
  value: ShipmentFinance; onChange: (value: ShipmentFinance) => void;
}) {
  function amount(key: "freight" | "qTerminalsOverride" | "doCharges" | "cciaCharges" | "additionalCharges" | "actualExpenses", label: string) {
    return <label>{label}<ShipmentAmountInput value={value[key] ?? null}
      onValueChange={(amount) => onChange({ ...value, [key]: amount === "" ? null : Number(amount) })} /></label>;
  }
  if (section === "invoice") return <div className="intake-grid">
      <label>Currency<select value={value.currency} onChange={(event) => {
        const currency = event.target.value;
        onChange({ ...value, currency, exchangeRate: currency === "USD" ? 3.64 : currency === "QAR" ? 1 : null });
      }}>{currencies.map((currency) => <option key={currency}>{currency}</option>)}</select></label>
      <label>Exchange Rate<input type="number" min=".00001" step="any" value={value.exchangeRate ?? ""}
        readOnly={value.currency === "USD" || value.currency === "QAR"}
        onChange={(event) => onChange({ ...value, exchangeRate: event.target.value ? Number(event.target.value) : null })} /></label>
      <label>Incoterm<select value={value.incoterm} onChange={(event) => onChange({ ...value, incoterm: event.target.value })}>
        <option value="">Select Incoterm</option>{incoterms.map((term) => <option key={term}>{term}</option>)}
      </select></label>
      {value.incoterm === "FOB" && amount("freight", "Freight Amount")}
    </div>;
  return <div className="intake-grid">
      {amount("doCharges", "DO Charges (QAR)")}
      {amount("cciaCharges", "QT CCIA Charges (QAR)")}
      {amount("additionalCharges", "Additional Charges (QAR)")}
      {amount("actualExpenses", "Actual Local Expenses (QAR)")}
      {Object.hasOwn(value, "qTerminalsOverride") && amount("qTerminalsOverride", "QTerminals Charges (QAR)")}
  </div>;
}
