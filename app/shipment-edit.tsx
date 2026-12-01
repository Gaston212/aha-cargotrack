"use client";

import { useState, type FormEvent } from "react";
import { qatarCalendarDay } from "./arrival-review";
import { ShipmentDocumentFields } from "./shipment-documents";
import { EstimatedFundSummary } from "./estimated-fund-summary";
import { readArrivalPlan, ShipmentArrivalFields } from "./shipment-arrival";
import { AdditionalVehicleModels, readVehicleModels } from "./vehicle-models";
import { clearanceImpliesCanReceived, clearanceStates, isDelivered, isDischarged, shipmentCanReceived, shipmentClearance, shipmentIsDraft, shipmentModes, shipmentStates, type Shipment } from "./shipments";

type EditProps = {
  shipment: Shipment;
  onSave: (shipment: Shipment) => void;
  onCancel: () => void;
};

export function ShipmentEdit({ shipment, onSave, onCancel }: EditProps) {
  const [state, setState] = useState(shipment.state);
  const [arrivedOn, setArrivedOn] = useState(shipment.arrivedOn ?? "");
  const [dischargedOn, setDischargedOn] = useState(shipment.dischargedOn ?? "");
  const [destinationCountry, setDestinationCountry] = useState(shipment.destinationCountry);
  const [clearance, setClearance] = useState(shipmentClearance(shipment) ?? "pending");
  const [canReceived, setCanReceived] = useState(shipmentCanReceived(shipment));
  const [error, setError] = useState("");
  const [model, setModel] = useState(shipment.vehicleModels?.[0]?.model ?? shipment.model ?? "");
  const [models, setModels] = useState(() => shipment.vehicleModels?.slice(1).map((entry) => ({
    model: entry.model, quantity: String(entry.quantity),
  })) ?? []);
  const [invoiceItems, setInvoiceItems] = useState(() => shipment.invoiceItems?.map((item) => ({
    number: item.number, amount: String(item.amountUsd ?? ""),
  })) ?? []);
  const isDraft = shipmentIsDraft(shipment);
  const [estimateFields, setEstimateFields] = useState({
    cargo: shipment.cargo,
    shipmentMode: shipment.shipmentMode ?? "Container",
    invoiceAmountUsd: String(shipment.invoiceAmountUsd ?? ""),
    cargoQuantity: String(shipment.vehicleModels?.[0]?.quantity ?? shipment.cargoQuantity ?? ""),
    freightUnits: String(shipment.freightUnits ?? ""),
    twenty: String(shipment.containerCounts?.twenty ?? ""),
    forty: String(shipment.containerCounts?.forty ?? ""),
  });
  const showClearance = Boolean(dischargedOn) && isDischarged(state);
  const savedClearance = showClearance ? (isDelivered(state) ? "cleared" : clearance) : undefined;
  const autoCanReceived = clearanceImpliesCanReceived(savedClearance);
  const { cargo, shipmentMode, invoiceAmountUsd, cargoQuantity, freightUnits, twenty, forty } = estimateFields;
  const vehicleModels = cargo === "Vehicles" && models.length ? readVehicleModels({ model, quantity: cargoQuantity }, models) : null;
  const estimate = {
    cargo, shipmentMode,
    invoiceAmountUsd: invoiceItems.length
      ? invoiceItems.some(({ amount }) => amount)
        ? Number(invoiceItems.reduce((sum, { amount }) => sum + Number(amount || 0), 0).toFixed(2)) : null
      : invoiceAmountUsd ? Number(invoiceAmountUsd) : null,
    cargoQuantity: vehicleModels?.length ? vehicleModels.reduce((sum, entry) => sum + entry.quantity, 0) : cargoQuantity ? Number(cargoQuantity) : null,
    freightUnits: freightUnits ? Number(freightUnits) : null,
    containerCounts: twenty || forty ? { twenty: Number(twenty), forty: Number(forty) } : null,
  };

  function setEstimateField<Key extends keyof typeof estimateFields>(field: Key, value: (typeof estimateFields)[Key]) {
    setEstimateFields((current) => ({ ...current, [field]: value }));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const arrival = readArrivalPlan(form, shipment);
    if (!arrival) {
      setError("Enter the intermediate port name.");
      return;
    }

    const origin = read("origin");
    const destination = read("destination");
    const carrier = read("carrier");
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const confirming = isDraft && submitter?.value === "confirm";
    if (confirming && (!read("brand") || !estimate.cargoQuantity || (cargo === "Vehicles" && !model.trim()))) {
      setError("Enter the brand and quantity, and a model for vehicles.");
      return;
    }
    if (cargo === "Vehicles" && models.length && !vehicleModels) {
      setError("Complete the model and quantity for each vehicle model.");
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
      entryStatus: confirming ? "confirmed" : shipment.entryStatus,
      origin, destination, carrier, destinationCountry, state, arrivedOn, dischargedOn,
      clearedOn: savedClearance === "cleared" ? read("clearedOn") : "",
      deliveredOn: isDelivered(state) ? read("deliveredOn") : "",
      closedOn: state === "closed" ? read("closedOn") : "",
      billOfLading: read("billOfLading"), bookingReference: read("bookingReference"),
      shippingLine: read("shippingLine"), vesselImo: read("vesselImo"),
      brand: read("brand"), model: cargo === "Vehicles" ? model.trim() : "", vehicleModels: vehicleModels ?? undefined,
      containerNumbers, vinNumbers, notes: read("notes"), landViaOman: form.has("landViaOman"),
      invoiceItems: invoiceItems.filter(({ number, amount }) => number.trim() || amount).map(({ number, amount }) => ({
        number: number.trim(), amountUsd: amount ? Number(amount) : null,
      })),
      clearance: savedClearance,
      originalDocumentsReceived: form.get("originalDocumentsReceived") === "yes",
      canReceived: canReceived || autoCanReceived,
    });
  }

  return (
    <form className="arrival-form" onSubmit={save}>
      <fieldset className="intake-section intake-status-section">
        <legend>Dates and Status</legend>
        <div className="intake-grid">
          <ShipmentArrivalFields shipment={{ ...shipment, destinationCountry }} />
          <label>Shipment status
            <select value={state} onChange={(event) => {
              const next = event.target.value as Shipment["state"];
              setState(next);
              if (next === "transit") setArrivedOn("");
              if (!isDischarged(next)) {
                setDischargedOn("");
                setClearance("pending");
              }
            }}>
              {Object.entries(shipmentStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>Actual destination arrival
            <input type="date" value={arrivedOn} max={qatarCalendarDay()} onChange={(event) => {
              const date = event.target.value;
              setArrivedOn(date);
              if (date && state === "transit") setState("arrived");
            }} />
          </label>
          <label>Actual intermediate port arrival
            <input type="date" name="portArrival" max={qatarCalendarDay()} defaultValue={shipment.connection?.arrivedOn} />
          </label>
          <label>Actual discharge date
            <input type="date" value={dischargedOn} required={isDischarged(state)} onChange={(event) => {
              const next = event.target.value;
              setDischargedOn(next);
              if (next && !isDischarged(state)) setState("port");
              if (!next) setClearance("pending");
            }} />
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
      </fieldset>
      <fieldset className="intake-section">
        <legend>Cargo Information</legend>
        <div className="intake-grid">
          <label>Brand<input name="brand" defaultValue={shipment.brand} /></label>
          {cargo === "Vehicles" && <label>Model<input value={model} onChange={(event) => setModel(event.target.value)} /></label>}
          <label>Product Type
            <select value={cargo} onChange={(event) => setEstimateField("cargo", event.target.value)}>
              <option>Vehicles</option>
              <option>Spare Parts</option>
            </select>
          </label>
          <label>Shipment mode
            <select value={shipmentMode} onChange={(event) => setEstimateField("shipmentMode", event.target.value as typeof shipmentMode)}>
              {shipmentModes.map((mode) => <option key={mode}>{mode}</option>)}
            </select>
          </label>
          <label>{cargo === "Vehicles" ? "Vehicle quantity" : "Package count (PKG)"}
            <input type="number" min="1" step="1" value={cargoQuantity}
              onChange={(event) => setEstimateField("cargoQuantity", event.target.value)} />
          </label>
          {cargo === "Vehicles" && <div className="full-field"><AdditionalVehicleModels entries={models} onChange={setModels} /></div>}
          <label>BL Number<input name="billOfLading" defaultValue={shipment.billOfLading} /></label>
          <label>Booking Ref<input name="bookingReference" defaultValue={shipment.bookingReference} /></label>
          <div className="planner-inputs full-field">
            <label>20 ft containers<input type="number" min="0" step="1" value={twenty}
              onChange={(event) => setEstimateField("twenty", event.target.value)} /></label>
            <label>40 ft containers<input type="number" min="0" step="1" value={forty}
              onChange={(event) => setEstimateField("forty", event.target.value)} /></label>
        </div>
        {shipmentMode !== "RORO" && (
          <label>{shipmentMode === "LCL" ? "Chargeable freight units" : "Container count"}
            <input type="number" min="1" step="1" value={freightUnits}
              placeholder={shipmentMode === "LCL" ? "Default: 1" : "From 20 ft and 40 ft counts"}
              onChange={(event) => setEstimateField("freightUnits", event.target.value)} />
          </label>
        )}
        {shipmentMode === "Container" && <label className="full-field">Container numbers<textarea rows={3} name="containerNumbers" defaultValue={shipment.containerNumbers?.join("\n")} /></label>}
        {cargo === "Vehicles" && <label className="full-field">VIN list<textarea rows={3} name="vinNumbers" defaultValue={shipment.vinNumbers?.join("\n")} /></label>}
        </div>
      </fieldset>
      <fieldset className="intake-section">
        <legend>Vessel &amp; Logistics</legend>
        <div className="intake-grid">
          <label>Origin port<input name="origin" defaultValue={shipment.origin} /></label>
          <label>Qatar destination<input name="destination" defaultValue={shipment.destination} required /></label>
          <label className="intake-check"><input type="checkbox" name="landViaOman" defaultChecked={shipment.landViaOman} /> Land via Oman</label>
          <label>Destination country code
            <input value={destinationCountry} required pattern="[A-Z]{2}" maxLength={2} placeholder="QA"
              onChange={(event) => setDestinationCountry(event.target.value.toUpperCase())} />
          </label>
          <label>Vessel IMO<input name="vesselImo" defaultValue={shipment.vesselImo} inputMode="numeric" maxLength={7} /></label>
        </div>
      </fieldset>
      <fieldset className="intake-section">
        <legend>Shipping Line (Local Agent)</legend>
        <div className="intake-grid">
          <label>Carrier / Agent<input name="carrier" defaultValue={shipment.carrier} /></label>
          <label>Shipping line<input name="shippingLine" defaultValue={shipment.shippingLine} /></label>
        </div>
      </fieldset>
      <ShipmentDocumentFields shipment={shipment} canReceived={canReceived} autoCanReceived={autoCanReceived}
        onCanChange={setCanReceived} />
      <fieldset className="intake-section">
        <legend>Financial Documentation &amp; Estimates</legend>
        {invoiceItems.length === 0 && <label>Invoice total (USD)
          <input type="number" min="0.01" step="0.01" value={invoiceAmountUsd}
            onChange={(event) => setEstimateField("invoiceAmountUsd", event.target.value)} />
        </label>}
        {invoiceItems.map((item, index) => <div className="intake-invoice" key={index}>
          <label>Invoice number<input value={item.number} onChange={(event) => {
            setInvoiceItems(invoiceItems.map((invoice, position) => position === index ? { ...invoice, number: event.target.value } : invoice));
          }} /></label>
          <label>Total (USD)<input type="number" step=".01" min=".01" value={item.amount} onChange={(event) => {
            setInvoiceItems(invoiceItems.map((invoice, position) => position === index ? { ...invoice, amount: event.target.value } : invoice));
          }} /></label>
          <button type="button" className="detail-button" onClick={() => {
            setInvoiceItems(invoiceItems.filter((_, position) => position !== index));
            if (invoiceItems.length === 1) setEstimateField("invoiceAmountUsd", "");
          }}>Remove</button>
        </div>)}
        <button type="button" className="detail-button" onClick={() => setInvoiceItems([
          ...invoiceItems, { number: "", amount: invoiceItems.length ? "" : invoiceAmountUsd },
        ])}>Add invoice</button>
        <EstimatedFundSummary inputs={estimate} />
      </fieldset>
      <label>Notes<textarea rows={3} name="notes" defaultValue={shipment.notes} /></label>
      {error && <p className="arrival-error" role="alert">{error}</p>}
      <div className="arrival-actions">
        <button className="detail-button" type="button" onClick={onCancel}>Cancel</button>
        <button className="detail-button save-eta" type="submit">Save Changes</button>
        {isDraft && <button className="detail-button save-eta" type="submit" value="confirm">Confirm Shipment</button>}
      </div>
    </form>
  );
}
