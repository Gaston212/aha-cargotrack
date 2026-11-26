"use client";

import { useEffect, useRef, useState } from "react";
import { Anchor, CalendarClock, ChevronDown, CircleCheck, Container, Search, Ship, X } from "lucide-react";
import { InspectionPlanner } from "./inspection-planner";
import { EstimatedFundSummary } from "./estimated-fund-summary";
import { nextCalendarDay } from "./inspection-plan";
import { arrivalStopDetails, qatarCalendarDay } from "./arrival-review";
import { NeedsAttention } from "./needs-attention";
import { clearanceStates, demoShipments, formatShipmentDate, isDelivered, shipmentCanReceived, shipmentClearance, shipmentContainerCount, shipmentStates, shipmentTitle, type ArrivalStop, type Shipment } from "./shipments";
import { ShipmentArrival, ShipmentArrivalForm } from "./shipment-arrival";
import { ShipmentDocumentsForm } from "./shipment-documents";
import { ShipmentEdit } from "./shipment-edit";

const states = Object.keys(shipmentStates) as Shipment["state"][];
const stateIcons = { transit: Ship, arrived: Ship, berthed: Anchor, port: Container, delivered: CircleCheck, closed: CircleCheck };
const shipmentStorageKey = "aha-cargotrack-demo-arrivals";
const dialogTitles = { details: "", eta: "Edit ETA", planner: "Inspection Planner", edit: "Edit Shipment", record: "Record Arrival", documents: "Edit Documents" };
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type DatabaseWorkspace = {
  shipments: Shipment[];
  canEdit: boolean;
  signOut: () => Promise<void>;
  actionError: string;
  save: (shipment: Shipment) => Promise<void>;
  create: (draftReference: string) => Promise<Shipment>;
};

export function ShipmentBoard({ database }: { database?: DatabaseWorkspace }) {
  const [query, setQuery] = useState("");
  const [selectedState, setSelectedState] = useState<Shipment["state"] | "all">("all");
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [dialogPage, setDialogPage] = useState<keyof typeof dialogTitles>("details");
  const [shipmentChanges, setShipmentChanges] = useState<Record<string, Partial<Shipment>>>({});
  const [selectedStop, setSelectedStop] = useState<ArrivalStop>("destination");
  const [today, setToday] = useState("");
  const [reviewMessage, setReviewMessage] = useState("");
  const [writeError, setWriteError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canEdit = database?.canEdit ?? true;
  const isDemo = !database;

  useEffect(() => {
    if (!isDemo) return;
    try {
      const saved = localStorage.getItem(shipmentStorageKey);
      const plans = saved ? JSON.parse(saved) : null;
      if (plans && typeof plans === "object" && !Array.isArray(plans)) setShipmentChanges(plans);
    } catch {
      // The demo still works when browser storage is unavailable.
    }
  }, [isDemo]);

  useEffect(() => {
    const refreshDate = () => setToday(qatarCalendarDay());
    refreshDate();
    const timer = window.setInterval(refreshDate, 30_000);
    window.addEventListener("focus", refreshDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshDate);
    };
  }, []);

  const shipments = database?.shipments ?? demoShipments.map((shipment) => ({
    ...shipment,
    ...shipmentChanges[shipment.reference],
  }));

  const needle = query.trim().toLowerCase();
  const visibleShipments = shipments.filter((shipment) => {
    const matchesState = selectedState === "all" || shipment.state === selectedState;
    const searchableValues = [shipment.reference, shipment.draftReference ?? "", shipmentTitle(shipment), shipment.cargo, shipment.origin, shipment.destination, shipment.carrier, shipment.connection?.port || ""];
    return matchesState && searchableValues.some((value) => value.toLowerCase().includes(needle));
  });

  useEffect(() => {
    if (selectedShipment && !dialogRef.current?.open) {
      dialogRef.current?.showModal();
    }
  }, [selectedShipment]);

  function openShipment(shipment: Shipment, page: keyof typeof dialogTitles = "details") {
    if (savingRef.current) return;
    setWriteError("");
    setSelectedStop("destination");
    setDialogPage(page);
    setSelectedShipment(shipment);
  }

  async function persistShipment(shipment: Shipment, changes: Partial<Shipment>) {
    if (!canEdit || savingRef.current) return false;
    const reference = shipment.reference;
    const updatedShipment = { ...shipment, ...changes };
    const etaReminders = { ...updatedShipment.etaReminders };
    for (const stop of ["destination", "intermediate"] as const) {
      const previous = arrivalStopDetails(shipment, stop);
      const updated = arrivalStopDetails(updatedShipment, stop);
      if (updated?.eta !== previous?.eta || updated?.port !== previous?.port || updated?.arrivedOn) {
        delete etaReminders[stop];
      }
    }
    if (database) {
      return runWrite(async () => {
        await database.save({ ...updatedShipment, etaReminders });
      });
    }
    const next = { ...shipmentChanges, [reference]: { ...shipmentChanges[reference], ...changes, etaReminders } };
    setShipmentChanges(next);
    try {
      localStorage.setItem(shipmentStorageKey, JSON.stringify(next));
    } catch {
      // Keep the update for the current session.
    }
    return true;
  }

  async function runWrite(write: () => Promise<void>) {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setWriteError("");
    try {
      await write();
      return true;
    } catch (error) {
      setWriteError(error instanceof Error ? error.message : "Could not save changes. Try again.");
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function saveShipment(changes: Partial<Shipment>) {
    if (!selectedShipment) return;
    if (await persistShipment(selectedShipment, changes)) dialogRef.current?.close();
  }

  async function reviewArrival(shipment: Shipment, stop: ArrivalStop, action: "update" | "record" | "remind") {
    if (!canEdit || savingRef.current) return;
    setWriteError("");
    setReviewMessage("");
    if (action === "remind") {
      const details = arrivalStopDetails(shipment, stop);
      if (!details) return;
      const remindOn = nextCalendarDay(qatarCalendarDay());
      if (!await persistShipment(shipment, { etaReminders: { ...shipment.etaReminders, [stop]: { eta: details.eta, port: details.port, remindOn } } })) return;
      setReviewMessage(`${shipmentTitle(shipment)} · ${details.port} reminder set for ${formatShipmentDate(remindOn)}.`);
      return;
    }
    setSelectedStop(stop);
    setDialogPage(action === "record" ? "record" : "eta");
    setSelectedShipment(shipment);
  }

  const selectedClearance = selectedShipment && shipmentClearance(selectedShipment);
  const dialogTitle = dialogTitles[dialogPage];

  return (
    <>
      <header className="masthead">
        <div className="frame masthead-inner">
          <div className="brand">
            <span className="brand-icon"><Anchor size={22} aria-hidden="true" /></span>
            <span>AHA CargoTrack</span>
          </div>
          {database ? <div className="workspace-account">
            <span className="demo-label">{canEdit ? "Admin" : "User"}</span>
            <button className="detail-button" type="button" onClick={() => void database.signOut()}>Sign out</button>
          </div> : <span className="demo-label">Demo data</span>}
        </div>
      </header>
      <main className="frame workspace">
        <h1>Shipment Dashboard</h1>
        {database?.actionError && <p role="alert">{database.actionError}</p>}
        {!selectedShipment && writeError && <p className="arrival-error" role="alert">{writeError}</p>}
        <div className="summary" aria-label="Shipment status summary">
          {states.map((state) => {
            const Icon = stateIcons[state];
            return (
              <button className="summary-card" key={state} type="button"
                aria-pressed={selectedState === state}
                onClick={() => setSelectedState((current) => current === state ? "all" : state)}>
                <span className={`summary-icon ${state}`}><Icon size={23} aria-hidden="true" /></span>
                <span>{shipmentStates[state]}</span>
                <strong>{shipments.filter((shipment) => shipment.state === state).length}</strong>
              </button>
            );
          })}
        </div>
        {today && <NeedsAttention shipments={shipments} today={today} message={reviewMessage} onAction={reviewArrival} canEdit={canEdit}
          onViewDetails={openShipment} onEditDocuments={(shipment) => openShipment(shipment, "documents")}
          onReceiveDocuments={async (shipment) => {
            if (!await persistShipment(shipment, { originalDocumentsReceived: true })) return;
            setReviewMessage(`${shipmentTitle(shipment)} · Original documents marked as received.`);
          }} />}
        <section className="manifest" aria-labelledby="manifest-title">
          <div className="manifest-head">
            <div>
              <h2 id="manifest-title">Shipment Register</h2>
              <p aria-live="polite">{visibleShipments.length} of {shipments.length} shipments</p>
            </div>
            <div className="filters">
              <label className="search">
                <Search size={18} aria-hidden="true" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} type="search"
                  aria-label="Search shipments" placeholder="Search by reference or carrier" />
              </label>
              <div className="status-filter">
                <select aria-label="Shipment status" value={selectedState}
                  onChange={(event) => setSelectedState(event.target.value as Shipment["state"] | "all")}>
                  <option value="all">All statuses</option>
                  {states.map((state) => <option key={state} value={state}>{shipmentStates[state]}</option>)}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </div>
            </div>
          </div>
          {database && canEdit && <form className="workspace-new-draft" onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const draftReference = String(new FormData(form).get("draftReference") ?? "").trim();
            if (!draftReference) {
              setWriteError("Enter a draft reference before saving.");
              return;
            }
            await runWrite(async () => {
              const draft = await database.create(draftReference);
              form.reset();
              setDialogPage("details");
              setSelectedStop("destination");
              setSelectedShipment(draft);
            });
          }}>
            <label>New shipment draft
              <input name="draftReference" placeholder="Draft reference" required maxLength={150} />
            </label>
            <button className="detail-button save-eta" type="submit" disabled={saving}>Save Draft</button>
          </form>}
          <div className="desktop-register">
            <table aria-labelledby="manifest-title">
              <thead><tr>
                <th scope="col">Shipment</th><th scope="col">Route</th><th scope="col">Carrier</th>
                <th scope="col">Estimated Arrival</th><th scope="col">Status</th><th scope="col">Details</th>
              </tr></thead>
              <tbody>
                {visibleShipments.map((shipment) => <tr key={shipment.reference}>
                  <th scope="row"><button type="button" className="shipment-title-button" onClick={() => openShipment(shipment)}>{shipmentTitle(shipment)}</button><span className="cargo">{shipment.cargo}</span></th>
                  <td>{shipment.origin}<span className="route-separator"> / </span>{shipment.destination}</td>
                  <td><bdi>{shipment.carrier}</bdi></td>
                  <td><ShipmentArrival shipment={shipment} onEdit={canEdit ? () => openShipment(shipment, "eta") : undefined} /></td>
                  <td><span className={`status ${shipment.state}`}>{shipmentStates[shipment.state]}</span></td>
                  <td><button type="button" className="detail-button" aria-label={`View details for ${shipmentTitle(shipment)}`}
                    onClick={() => openShipment(shipment)}>View details</button></td>
                </tr>)}
                {visibleShipments.length === 0 && <tr><td className="empty" colSpan={6}>No shipments match your search.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mobile-register">
            {visibleShipments.length === 0 ? (
              <p className="empty">No shipments match your search.</p>
            ) : (
              <ul className="shipment-cards">
                {visibleShipments.map((shipment) => (
                  <li key={shipment.reference} className="shipment-card">
                    <div className="shipment-card-head">
                      <div>
                        <h3><button type="button" className="shipment-title-button" onClick={() => openShipment(shipment)}>{shipmentTitle(shipment)}</button></h3>
                        <span className="cargo">{shipment.cargo}</span>
                      </div>
                      <span className={`status ${shipment.state}`}>{shipmentStates[shipment.state]}</span>
                    </div>
                    <dl>
                      <div><dt>Route</dt><dd>{shipment.origin} / {shipment.destination}</dd></div>
                      <div><dt>Carrier</dt><dd>{shipment.carrier}</dd></div>
                      <div><dt>Arrival</dt><dd><ShipmentArrival shipment={shipment} onEdit={canEdit ? () => openShipment(shipment, "eta") : undefined} /></dd></div>
                    </dl>
                    <button type="button" className="detail-button" aria-label={`View details for ${shipmentTitle(shipment)}`}
                      onClick={() => openShipment(shipment)}>View details</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
      <dialog ref={dialogRef} className={dialogPage === "planner" ? "planner-dialog" : undefined}
        aria-labelledby="detail-title" onCancel={(event) => { if (savingRef.current) event.preventDefault(); }}
        onClose={() => { setSelectedShipment(null); setWriteError(""); }}>
        {selectedShipment && <>
          <div className="detail-head">
            <h2 id="detail-title">{dialogTitle && `${dialogTitle} · `}{shipmentTitle(selectedShipment)}</h2>
            <button type="button" className="icon-button" aria-label="Close details" disabled={saving}
              onClick={() => dialogRef.current?.close()}><X size={22} aria-hidden="true" /></button>
          </div>
          {writeError && <p className="arrival-error" role="alert">{writeError}</p>}
          {saving && <p role="status">Saving…</p>}
          <fieldset className="workspace-dialog-content" disabled={saving}>
          {dialogPage === "eta" && (
            <ShipmentArrivalForm shipment={selectedShipment} focusStop={selectedStop} onSave={saveShipment}
              onCancel={() => dialogRef.current?.close()} />
          )}
          {dialogPage === "record" && (
            <form className="arrival-form" onSubmit={(event) => {
              event.preventDefault();
              const arrivedOn = String(new FormData(event.currentTarget).get("arrivedOn") ?? "");
              if (!arrivedOn || arrivedOn > qatarCalendarDay()) return;
              if (selectedStop === "intermediate" && selectedShipment.connection) {
                saveShipment({ connection: { ...selectedShipment.connection, arrivedOn } });
              } else if (selectedStop === "destination") {
                saveShipment({ arrivedOn, state: "arrived" });
              }
            }}>
              <label>Actual arrival at {arrivalStopDetails(selectedShipment, selectedStop)?.port}
                <input name="arrivedOn" type="date" required defaultValue={today} max={today} autoFocus />
              </label>
              <div className="arrival-actions">
                <button type="button" className="detail-button" onClick={() => dialogRef.current?.close()}>Cancel</button>
                <button type="submit" className="detail-button save-eta">Save Arrival</button>
              </div>
            </form>
          )}
          {dialogPage === "edit" && (
            <ShipmentEdit shipment={selectedShipment} onSave={saveShipment} onCancel={() => setDialogPage("details")} />
          )}
          {dialogPage === "documents" && (
            <ShipmentDocumentsForm shipment={selectedShipment} onSave={saveShipment} onCancel={() => dialogRef.current?.close()} />
          )}
          {dialogPage === "planner" && <InspectionPlanner shipment={selectedShipment} />}
          {dialogPage === "details" && (
            <>
              <dl>
                <div><dt>Arrival</dt><dd><ShipmentArrival shipment={selectedShipment} onEdit={canEdit ? () => setDialogPage("eta") : undefined} /></dd></div>
                {selectedShipment.draftReference && <div><dt>Draft reference</dt><dd>{selectedShipment.draftReference}</dd></div>}
                <div><dt>Cargo</dt><dd>{selectedShipment.cargo}</dd></div>
                {selectedShipment.brand && <div><dt>Brand</dt><dd>{selectedShipment.brand}</dd></div>}
                {selectedShipment.model && <div><dt>Model</dt><dd>{selectedShipment.model}</dd></div>}
                {selectedShipment.cargoQuantity != null && (
                  <div><dt>{selectedShipment.cargo === "Spare Parts" ? "Package count (PKG)" : "Vehicle quantity"}</dt><dd>{selectedShipment.cargoQuantity}</dd></div>
                )}
                <div><dt>Shipment mode</dt><dd>{selectedShipment.shipmentMode ?? "Container"}</dd></div>
                {(selectedShipment.shipmentMode ?? "Container") === "Container" && shipmentContainerCount(selectedShipment) > 0 && (
                  <div><dt>Container count</dt><dd>{shipmentContainerCount(selectedShipment)}</dd></div>
                )}
                {selectedShipment.shipmentMode === "LCL" && selectedShipment.freightUnits != null && (
                  <div><dt>Chargeable freight units</dt><dd>{selectedShipment.freightUnits}</dd></div>
                )}
                {selectedShipment.containerCounts && (
                  <div><dt>Container sizes</dt><dd>{selectedShipment.containerCounts.twenty} × 20 ft · {selectedShipment.containerCounts.forty} × 40 ft</dd></div>
                )}
                <div><dt>Route</dt><dd>{selectedShipment.origin} / {selectedShipment.destination}</dd></div>
                <div><dt>Destination country</dt><dd>{selectedShipment.destinationCountry}</dd></div>
                <div><dt>Carrier</dt><dd><bdi>{selectedShipment.carrier}</bdi></dd></div>
                <div><dt>Status</dt><dd>{shipmentStates[selectedShipment.state]}</dd></div>
                <div><dt>Original Documents</dt><dd>{selectedShipment.originalDocumentsReceived ? "Received" : "Not received"}</dd></div>
                <div><dt>CAN</dt><dd>{shipmentCanReceived(selectedShipment) ? "Received" : "Not received"}</dd></div>
                {selectedShipment.invoiceAmountUsd != null && (
                  <div><dt>Invoice total</dt><dd>{usd.format(selectedShipment.invoiceAmountUsd)}</dd></div>
                )}
                {selectedShipment.arrivedOn && <div><dt>Actual arrival</dt><dd>{formatShipmentDate(selectedShipment.arrivedOn)}</dd></div>}
                {selectedShipment.connection?.arrivedOn && (
                  <div><dt>Arrival at {selectedShipment.connection.port}</dt><dd>{formatShipmentDate(selectedShipment.connection.arrivedOn)}</dd></div>
                )}
                {selectedClearance && <>
                  <div><dt>Discharged</dt><dd>{formatShipmentDate(selectedShipment.dischargedOn!)}</dd></div>
                  <div><dt>Clearance</dt><dd>{clearanceStates[selectedClearance]}</dd></div>
                </>}
              </dl>
              {selectedShipment.invoiceAmountUsd != null && <EstimatedFundSummary inputs={selectedShipment} />}
              <div className="shipment-actions">
                {canEdit && <button type="button" className="detail-button save-eta" onClick={() => setDialogPage("edit")}>Edit Shipment</button>}
                {!isDelivered(selectedShipment.state) &&
                  selectedShipment.destinationCountry === "QA" && selectedShipment.destination.trim().toLowerCase() === "hamad port" && (
                    <button type="button" className="detail-button planner-launch" onClick={() => setDialogPage("planner")}>
                      <CalendarClock size={18} aria-hidden="true" /> Inspection Planner
                    </button>
                )}
              </div>
            </>
          )}
          </fieldset>
        </>}
      </dialog>
    </>
  );
}
