"use client";

import { useState, type FormEvent } from "react";
import { qatarCalendarDay } from "./arrival-review";
import { ShipmentDocumentFields } from "./shipment-documents";
import { readShipmentDocument, type ShipmentDocumentType } from "./shipment-document-reader";
import { ShipmentScanButtons } from "./shipment-scan-buttons";
import { shipmentFinance } from "./shipment-finance";
import { ShipmentFinanceFields } from "./shipment-finance-fields";
import { ShipmentAmountInput } from "./shipment-amount-input";
import { EstimatedFundSummary } from "./estimated-fund-summary";
import { readArrivalPlan } from "./shipment-arrival";
import { IntermediatePortsFields } from "./intermediate-ports";
import { ShipmentSectionsNav } from "./shipment-sections-nav";
import { AdditionalVehicleModels, readVehicleModels } from "./vehicle-models";
import { clearanceImpliesCanReceived, clearanceStates, isDelivered, isDischarged, shipmentCanReceived, shipmentClearance, shipmentModes, shipmentIntermediatePorts, shipmentStates, supplierCountry, type Shipment, shipmentChoices } from "./shipments";

type EditProps = {
  shipment: Shipment;
  shipments: Shipment[];
  onSave: (shipment: Shipment) => void;
  onCancel: () => void;
};

export function ShipmentEdit({ shipment, shipments, onSave, onCancel }: EditProps) {
  const [state, setState] = useState(shipment.state);
  const [dischargedOn, setDischargedOn] = useState(shipment.arrivedOn || shipment.dischargedOn || "");
  const [financeFields, setFinance] = useState(() => shipmentFinance(shipment));
  const [primaryQuantity, setPrimaryQuantity] = useState(String(shipment.vehicleModels?.[0]?.quantity ?? shipment.cargoQuantity ?? ""));
  const initialCounts = shipment.containerCounts;
  const mixedSizes = Boolean(initialCounts?.twenty && initialCounts.forty);
  const [containerSize, setContainerSize] = useState<"mixed" | "20" | "40" | "">(
    mixedSizes ? "mixed" : initialCounts?.twenty ? "20" : initialCounts?.forty ? "40" : "");
  const [clearance, setClearance] = useState(shipmentClearance(shipment) ?? "pending");
  const [canReceived, setCanReceived] = useState(shipmentCanReceived(shipment));
  const [error, setError] = useState("");
  const [scannedFields, setScannedFields] = useState({
    billOfLading: shipment.billOfLading ?? "", bookingReference: shipment.bookingReference ?? "",
    carrier: shipment.carrier, shippingLine: shipment.shippingLine ?? "", vesselImo: shipment.vesselImo ?? "",
    origin: shipment.origin, containerNumbers: shipment.containerNumbers?.join("\n") ?? "",
    vinNumbers: shipment.vinNumbers?.join("\n") ?? "",
  });
  type ScanField = keyof typeof scannedFields | "invoiceNumber" | "invoiceTotal";
  const [scanType, setScanType] = useState<ShipmentDocumentType>();
  const [scanStatus, setScanStatus] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [scanSuggestions, setScanSuggestions] = useState<{ key: ScanField; label: string; value: string; selected: boolean }[]>([]);
  const [model, setModel] = useState(shipment.vehicleModels?.[0]?.model ?? shipment.model ?? "");
  const [models, setModels] = useState(() => shipment.vehicleModels?.slice(1).map((entry) => ({
    model: entry.model, quantity: String(entry.quantity),
  })) ?? []);
  const [invoiceItems, setInvoiceItems] = useState(() => financeFields.invoices.length ? financeFields.invoices.map((item) => ({
    number: item.number, amount: String(item.amount ?? ""),
  })) : [{ number: "", amount: "" }]);
  const [brand, setBrand] = useState(shipment.brand ?? "");
  const choices = shipmentChoices(shipments, brand);
  const [estimateFields, setEstimateFields] = useState({
    cargo: shipment.cargo,
    shipmentMode: shipment.shipmentMode ?? "Container",
    cargoQuantity: String(shipment.cargoQuantity ?? ""),
    freightUnits: String(shipment.freightUnits ?? (initialCounts ? initialCounts.twenty + initialCounts.forty : "")),
  });
  const showClearance = Boolean(dischargedOn) && isDischarged(state);
  const savedClearance = showClearance ? (isDelivered(state) ? "cleared" : clearance) : undefined;
  const autoCanReceived = clearanceImpliesCanReceived(savedClearance);
  const { cargo, shipmentMode, cargoQuantity, freightUnits } = estimateFields;
  const vehicleModels = cargo === "Vehicles" && model ? readVehicleModels({ model, quantity: primaryQuantity }, models) : null;
  const invoiceEntries = invoiceItems.filter(({ number, amount }) => number.trim() || amount).map(({ number, amount }) => ({
    number: number.trim(), amount: amount ? Number(amount) : null,
  }));
  const estimate = {
    cargo, shipmentMode,
    finance: { ...financeFields, invoices: invoiceEntries,
      invoiceCount: invoiceEntries.length === financeFields.invoices.length ? financeFields.invoiceCount : undefined },
    cargoQuantity: cargoQuantity ? Number(cargoQuantity) : null,
    freightUnits: shipmentMode === "Container" && freightUnits ? Number(freightUnits) : null,
    containerCounts: shipmentMode !== "Container" ? null : containerSize === "mixed" ? initialCounts
      : freightUnits && containerSize ? { twenty: containerSize === "20" ? Number(freightUnits) : 0,
        forty: containerSize === "40" ? Number(freightUnits) : 0 } : null,
  };

  function setEstimateField<Key extends keyof typeof estimateFields>(field: Key, value: (typeof estimateFields)[Key]) {
    setEstimateFields((current) => ({ ...current, [field]: value }));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (scanBusy || scanSuggestions.length) return;
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const arrival = readArrivalPlan(form, shipment);
    if (!arrival) {
      setError("Enter a port name and ETA for each intermediate stop.");
      return;
    }

    const origin = read("origin");
    const destination = read("destination");
    const carrier = read("carrier");
    if (cargo === "Vehicles" && (!vehicleModels || vehicleModels.reduce((sum, item) => sum + item.quantity, 0) !== estimate.cargoQuantity)) {
      setError("Enter each model quantity. Their total must match QTY.");
      return;
    }
    if (!destination) {
      setError("Enter the Qatar destination.");
      return;
    }
    if (read("vesselImo") && !/^\d{7}$/.test(read("vesselImo"))) {
      setError("Enter a seven-digit vessel IMO.");
      return;
    }
    const parseList = (name: string) => [...new Set(read(name).toUpperCase().split(/[\s,;]+/).filter(Boolean))];
    const containerNumbers = shipmentMode === "Container" ? parseList("containerNumbers") : [];
    const vinNumbers = cargo === "Vehicles" ? parseList("vinNumbers") : [];
    if (containerNumbers.some((value) => !/^[A-Z]{3}[UJZ]\d{7}$/.test(value)) ||
        vinNumbers.some((value) => !/^[A-HJ-NPR-Z0-9]{17}$/.test(value))) {
      setError("Check the container numbers and VINs. Use one complete number per line.");
      return;
    }

    onSave({
      ...shipment, ...arrival, ...estimate,
      origin, destination, carrier, destinationCountry: "QA", state, dischargedOn, arrivedOn: dischargedOn,
      clearedOn: savedClearance === "cleared" ? read("clearedOn") : "",
      deliveredOn: isDelivered(state) ? read("deliveredOn") : "",
      closedOn: state === "closed" ? read("closedOn") : "",
      billOfLading: read("billOfLading"), bookingReference: read("bookingReference"),
      shippingLine: read("shippingLine"), vesselImo: read("vesselImo"),
      brand: read("brand"), model: cargo === "Vehicles" ? model.trim() : "", vehicleModels: vehicleModels ?? undefined,
      containerNumbers, vinNumbers, notes: read("notes"), landViaOman: shipment.landViaOman,
      clearance: savedClearance,
      originalDocumentsReceived: form.get("originalDocumentsReceived") === "yes",
      canReceived: canReceived || autoCanReceived,
    });
  }

  async function scan(file: File | undefined, type: ShipmentDocumentType) {
    if (!file || scanBusy) return;
    setScanBusy(true);
    setScanType(type);
    setScanStatus("Reading the document…");
    setScanSuggestions([]);
    try {
      const data = await readShipmentDocument(file, type, setScanStatus);
      const fields: [ScanField, string][] = [
        ["billOfLading", "B/L number"], ["bookingReference", "Booking reference"], ["carrier", "Freight Forwarder"],
        ["shippingLine", "Shipping line"], ["vesselImo", "Vessel IMO"],
        ["containerNumbers", "Container numbers"], ["vinNumbers", "VIN list"],
        ["invoiceNumber", "Invoice number"], ["invoiceTotal", "Invoice amount"],
      ];
      const suggestions = fields.flatMap(([key, label]) => {
        const value = data[key];
        const selected = !(key in scannedFields) || !scannedFields[key as keyof typeof scannedFields];
        return value ? [{ key, label, value, selected }] : [];
      });
      setScanSuggestions(suggestions);
      setScanStatus(suggestions.length ? "Review the suggested changes." : "No matching fields were found.");
    } catch (problem) {
      setScanStatus(problem instanceof Error ? problem.message : "Could not read the document.");
    } finally { setScanBusy(false); }
  }

  function applyScan() {
    const invoice = { number: "", amount: "" };
    const next = { ...scannedFields };
    for (const { key, value } of scanSuggestions.filter(({ selected }) => selected)) {
      if (key === "invoiceNumber") invoice.number = value;
      else if (key === "invoiceTotal") invoice.amount = value;
      else next[key] = value;
    }
    setScannedFields(next);
    if (invoice.number || invoice.amount) {
      const entries = [...invoiceItems];
      const matching = invoice.number ? entries.findIndex(({ number }) => number.trim().toUpperCase() === invoice.number.toUpperCase()) : -1;
      const available = entries.findIndex(({ number, amount }) => !number && !amount);
      const position = matching >= 0 ? matching : available;
      if (position >= 0) entries[position] = {
        number: invoice.number || entries[position].number, amount: invoice.amount || entries[position].amount,
      };
      else entries.push(invoice);
      setInvoiceItems(entries);
    }
    setScanSuggestions([]);
    setScanStatus("Selected fields applied.");
  }

  function scanSection(type: ShipmentDocumentType, label: string) {
    return <>
      <ShipmentScanButtons document={label} reading={scanBusy} onFile={(file) => void scan(file, type)} />
      {scanType === type && scanStatus && <p role="status">{scanStatus}</p>}
      {scanType === type && scanSuggestions.length > 0 && <div className="intake-review">
        {scanSuggestions.map(({ key, label, value, selected }) => <label key={key}>
          <input type="checkbox" checked={selected} onChange={(event) => setScanSuggestions((current) => current
            .map((item) => item.key === key ? { ...item, selected: event.target.checked } : item))} />
          <span><strong>{label}</strong><small>{value.replace(/\n/g, ", ")}</small></span>
        </label>)}
        <div className="intake-actions">
          <button type="button" className="detail-button" onClick={() => { setScanSuggestions([]); setScanStatus(""); }}>Discard suggestions</button>
          <button type="button" className="detail-button save-eta" disabled={!scanSuggestions.some(({ selected }) => selected)} onClick={applyScan}>Apply selected fields</button>
        </div>
      </div>}
    </>;
  }

  function scannedInput(field: keyof typeof scannedFields) {
    return {
      name: field, value: scannedFields[field],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = event.target.value;
        setScannedFields((current) => ({ ...current, [field]: value }));
      },
    };
  }

  return (
    <form className="arrival-form shipment-editor" onSubmit={save}>
      {Object.entries(choices).map(([key, values]) => <datalist key={key} id={`edit-${key}`}>
        {values.map((value) => <option key={value} value={value} />)}
      </datalist>)}
      <ShipmentSectionsNav sections={[
        ["shipment", "Shipment"], ["arrival", "Arrival & Status"], ["shipping", "Shipping"],
        ["invoicing", "Invoicing"], ["costs", "Costs"], ...(cargo === "Vehicles" ? [["vin", "VINs"]] as const : []),
        ["notes", "Notes"],
      ]} />
      <fieldset className="intake-section" tabIndex={-1} data-section="shipment">
        <legend>Shipment Details</legend>
        <div className="intake-grid">
          <label>Brand<input list="edit-brand" name="brand" value={brand} onChange={(event) => {
            const value = event.target.value;
            setBrand(value);
            setScannedFields((current) => ({ ...current, origin: supplierCountry(value, shipments) }));
          }} /></label>
          <label>Product Type
            <select value={cargo} onChange={(event) => setEstimateField("cargo", event.target.value)}>
              <option>Vehicles</option>
              <option>Spare Parts</option>
            </select>
          </label>
          <label>{cargo === "Vehicles" ? "QTY (total vehicles)" : "Package count (PKG)"}
            <input type="number" min="1" step="1" value={cargoQuantity}
              onChange={(event) => setEstimateField("cargoQuantity", event.target.value)} />
          </label>
        </div>
        {cargo === "Vehicles" && <div className="shipment-model-block">
          <div className="shipment-model-row">
            <label>Model 1<input list="edit-model" value={model} onChange={(event) => setModel(event.target.value)} /></label>
            <label>Model 1 quantity<input type="number" min="1" step="1" value={primaryQuantity} onChange={(event) => setPrimaryQuantity(event.target.value)} /></label>
          </div>
          <AdditionalVehicleModels list="edit-model" entries={models} onChange={setModels} />
        </div>}
      </fieldset>
      <fieldset className="intake-section intake-status-section" tabIndex={-1} data-section="arrival">
        <legend>Arrival &amp; Status</legend>
        <div className="intake-grid">
          <label>Qatar ETA<input type="date" name="eta" defaultValue={shipment.eta} /></label>
          <div className="shipment-date-with-action"><label>ATA
            <input type="date" value={dischargedOn} required={isDischarged(state) && (!isDischarged(shipment.state) || Boolean(shipment.dischargedOn))} onChange={(event) => {
              const next = event.target.value;
              setDischargedOn(next);
              if (next && !isDischarged(state)) setState("port");
              if (!next) setClearance("pending");
            }} />
          </label>
          <button type="button" className="detail-button" onClick={(event) => {
            const eta = String(new FormData(event.currentTarget.form!).get("eta") ?? "");
            if (eta) { setDischargedOn(eta); if (!isDischarged(state)) setState("port"); }
          }}>Use ETA</button></div>
          <label>Shipment status
            <select value={state} onChange={(event) => {
              const next = event.target.value as Shipment["state"];
              setState(next);
              if (!isDischarged(next)) {
                setDischargedOn("");
                setClearance("pending");
              }
            }}>
              {Object.entries(shipmentStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {showClearance && (
            <label>Clearance status
              <select value={isDelivered(state) ? "cleared" : clearance} disabled={isDelivered(state)}
                onChange={(event) => setClearance(event.target.value as keyof typeof clearanceStates)}>
                {Object.entries(clearanceStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          )}
          {savedClearance === "cleared" && <label>Actual clearance date
            <input type="date" name="clearedOn" defaultValue={shipment.clearedOn} max={qatarCalendarDay()} />
          </label>}
          {isDelivered(state) && <label>Actual delivery date
            <input type="date" name="deliveredOn" defaultValue={shipment.deliveredOn} max={qatarCalendarDay()} />
          </label>}
          {state === "closed" && <label>Actual closure date
            <input type="date" name="closedOn" defaultValue={shipment.closedOn} max={qatarCalendarDay()} />
          </label>}
        </div>
        {!isDischarged(shipment.state) && !shipment.arrivedOn &&
          <IntermediatePortsFields initial={shipmentIntermediatePorts(shipment)} />}
      </fieldset>
      <fieldset className="intake-section" tabIndex={-1} data-section="shipping">
        <legend>Shipping</legend>
        {scanSection("billOfLading", "B/L")}
        <div className="intake-grid shipment-shipping-grid">
          <label>BL Number<input {...scannedInput("billOfLading")} /></label>
          <label>Booking Ref<input {...scannedInput("bookingReference")} /></label>
          <label>Freight Forwarder<input list="edit-carrier" {...scannedInput("carrier")} /></label>
          <label>Shipping line<input list="edit-shippingLine" {...scannedInput("shippingLine")} /></label>
          <label>POL (Supplier Country)<input {...scannedInput("origin")} /></label>
          <label>Final destination in Qatar<input name="destination" defaultValue={shipment.destination || "Hamad Port"} required /></label>
          <label>Vessel IMO<input {...scannedInput("vesselImo")} inputMode="numeric" maxLength={7} /></label>
          <label>Shipment mode
            <select value={shipmentMode} onChange={(event) => setEstimateField("shipmentMode", event.target.value as typeof shipmentMode)}>
              {shipmentModes.map((mode) => <option key={mode}>{mode}</option>)}
            </select>
          </label>
          {shipmentMode === "Container" && <label>Container Size<select value={containerSize}
            onChange={(event) => setContainerSize(event.target.value as "20" | "40" | "" | "mixed")}>
            <option value="">Select size</option><option value="20">20 FT</option><option value="40">40 FT</option>
            {mixedSizes && <option value="mixed">Existing mixed sizes</option>}
          </select></label>}
          {containerSize === "mixed" && shipmentMode === "Container" && <p className="intake-hint">Saved sizes: {initialCounts?.twenty} × 20 ft and {initialCounts?.forty} × 40 ft.</p>}
          {shipmentMode === "Container" && <label>Container count
            <input type="number" min="1" step="1" value={freightUnits}
              onChange={(event) => {
                if (containerSize === "mixed") setContainerSize("");
                setEstimateField("freightUnits", event.target.value);
              }} />
          </label>}
        </div>
          {shipmentMode === "Container" && <details className="shipment-disclosure full-field">
            <summary className="detail-button">Container numbers</summary>
            <label>One container number per line<textarea rows={3} {...scannedInput("containerNumbers")} /></label>
          </details>}
      </fieldset>
      <ShipmentDocumentFields shipment={shipment} canReceived={canReceived} autoCanReceived={autoCanReceived}
        onCanChange={setCanReceived} />
      <fieldset className="intake-section" tabIndex={-1} data-section="invoicing">
        <legend>Invoicing</legend>
        {scanSection("invoice", "invoice")}
        {invoiceItems.map((item, index) => <div className="intake-invoice shipment-invoice-row" key={index}>
          <label>Invoice number<input list="edit-invoiceNumber" value={item.number} onChange={(event) => {
            setInvoiceItems(invoiceItems.map((invoice, position) => position === index ? { ...invoice, number: event.target.value } : invoice));
          }} /></label>
          <label>Invoice amount ({financeFields.currency})<ShipmentAmountInput minimum={0.01} value={item.amount} onValueChange={(amount) => {
            setInvoiceItems(invoiceItems.map((invoice, position) => position === index ? { ...invoice, amount } : invoice));
          }} /></label>
          {index > 0 && <button type="button" className="detail-button" onClick={() =>
            setInvoiceItems(invoiceItems.filter((_, position) => position !== index))}>Remove</button>}
        </div>)}
        <button type="button" className="detail-button intake-inline-button" onClick={() => setInvoiceItems([
          ...invoiceItems, { number: "", amount: "" },
        ])}>Add invoice</button>
        <ShipmentFinanceFields section="invoice" value={financeFields} onChange={setFinance} />
      </fieldset>
      <fieldset className="intake-section" tabIndex={-1} data-section="costs">
        <legend>Costs</legend>
        <ShipmentFinanceFields section="costs" value={financeFields} onChange={setFinance} />
        <EstimatedFundSummary inputs={estimate} />
      </fieldset>
      {cargo === "Vehicles" && <fieldset className="intake-section" tabIndex={-1} data-section="vin">
        <legend>VIN List</legend>
        {scanSection("vinList", "VIN list")}
        <details className="shipment-disclosure">
          <summary className="detail-button">VIN list</summary>
          <label>One VIN per line<textarea rows={3} {...scannedInput("vinNumbers")} /></label>
        </details>
      </fieldset>}
      <fieldset className="intake-section" tabIndex={-1} data-section="notes">
        <legend>Notes</legend>
        <label>Shipment notes<textarea rows={3} name="notes" defaultValue={shipment.notes} /></label>
      </fieldset>
      {error && <p className="arrival-error" role="alert">{error}</p>}
      <div className="arrival-actions intake-footer">
        <button className="detail-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="detail-button save-eta" type="submit" disabled={scanBusy || !!scanSuggestions.length}>Save Changes</button>
      </div>
    </form>
  );
}
