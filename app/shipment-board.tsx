"use client";

import { useEffect, useRef, useState } from "react";
import { Anchor, CalendarClock, ChevronDown, CircleCheck, Container, Search, Ship, X } from "lucide-react";
import { InspectionPlanner } from "./inspection-planner";
import { clearanceStates, demoShipments, formatShipmentDate, isDelivered, shipmentClearance, shipmentStates, type Shipment } from "./shipments";
import { ShipmentArrival, ShipmentArrivalForm } from "./shipment-arrival";
import { ShipmentEdit } from "./shipment-edit";

const states = Object.keys(shipmentStates) as Shipment["state"][];
const stateIcons = { transit: Ship, arrived: Ship, berthed: Anchor, port: Container, delivered: CircleCheck, closed: CircleCheck };
const shipmentStorageKey = "aha-cargotrack-demo-arrivals";

export function ShipmentBoard() {
  const [query, setQuery] = useState("");
  const [selectedState, setSelectedState] = useState<Shipment["state"] | "all">("all");
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [dialogPage, setDialogPage] = useState<"details" | "eta" | "planner" | "edit">("details");
  const [shipmentChanges, setShipmentChanges] = useState<Record<string, Partial<Shipment>>>({});
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(shipmentStorageKey);
      const plans = saved ? JSON.parse(saved) : null;
      if (plans && typeof plans === "object" && !Array.isArray(plans)) setShipmentChanges(plans);
    } catch {
      // The demo still works when browser storage is unavailable.
    }
  }, []);

  const shipments = demoShipments.map((shipment) => ({
    ...shipment,
    ...shipmentChanges[shipment.reference],
  }));

  const needle = query.trim().toLowerCase();
  const visibleShipments = shipments.filter((shipment) => {
    const matchesState = selectedState === "all" || shipment.state === selectedState;
    const searchableValues = [shipment.reference, shipment.cargo, shipment.origin, shipment.destination, shipment.carrier, shipment.connection?.port || ""];
    return matchesState && searchableValues.some((value) => value.toLowerCase().includes(needle));
  });

  useEffect(() => {
    if (selectedShipment && !dialogRef.current?.open) {
      dialogRef.current?.showModal();
    }
  }, [selectedShipment]);

  function openShipment(shipment: Shipment, editEta = false) {
    setDialogPage(editEta ? "eta" : "details");
    setSelectedShipment(shipment);
  }

  function saveShipment(changes: Partial<Shipment>) {
    if (!selectedShipment) return;
    const reference = selectedShipment.reference;
    const next = { ...shipmentChanges, [reference]: { ...shipmentChanges[reference], ...changes } };
    setShipmentChanges(next);
    try {
      localStorage.setItem(shipmentStorageKey, JSON.stringify(next));
    } catch {
      // Keep the update for the current session.
    }
    dialogRef.current?.close();
  }

  const selectedClearance = selectedShipment && shipmentClearance(selectedShipment);
  const dialogTitle = { details: "Shipment", eta: "Edit ETA", planner: "Inspection Planner", edit: "Edit Shipment" }[dialogPage];

  return (
    <>
      <header className="masthead">
        <div className="frame masthead-inner">
          <div className="brand">
            <span className="brand-icon"><Anchor size={22} aria-hidden="true" /></span>
            <span>AHA CargoTrack</span>
          </div>
          <span className="demo-label">Demo data</span>
        </div>
      </header>
      <main className="frame workspace">
        <h1>Shipment Dashboard</h1>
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
        <section className="manifest" aria-labelledby="manifest-title">
          <div className="manifest-head">
            <div>
              <h2 id="manifest-title">Shipment Register</h2>
              <p aria-live="polite">{visibleShipments.length} of {demoShipments.length} shipments</p>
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
          <div className="desktop-register">
            <table aria-labelledby="manifest-title">
              <thead><tr>
                <th scope="col">Shipment</th><th scope="col">Route</th><th scope="col">Carrier</th>
                <th scope="col">Estimated Arrival</th><th scope="col">Status</th><th scope="col">Details</th>
              </tr></thead>
              <tbody>
                {visibleShipments.map((shipment) => <tr key={shipment.reference}>
                  <th scope="row"><bdi>{shipment.reference}</bdi><span className="cargo">{shipment.cargo}</span></th>
                  <td>{shipment.origin}<span className="route-separator"> / </span>{shipment.destination}</td>
                  <td><bdi>{shipment.carrier}</bdi></td>
                  <td><ShipmentArrival shipment={shipment} onEdit={() => openShipment(shipment, true)} /></td>
                  <td><span className={`status ${shipment.state}`}>{shipmentStates[shipment.state]}</span></td>
                  <td><button type="button" className="detail-button" aria-label={`View details for ${shipment.reference}`}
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
                        <h3>{shipment.reference}</h3>
                        <span className="cargo">{shipment.cargo}</span>
                      </div>
                      <span className={`status ${shipment.state}`}>{shipmentStates[shipment.state]}</span>
                    </div>
                    <dl>
                      <div><dt>Route</dt><dd>{shipment.origin} / {shipment.destination}</dd></div>
                      <div><dt>Carrier</dt><dd>{shipment.carrier}</dd></div>
                      <div><dt>Arrival</dt><dd><ShipmentArrival shipment={shipment} onEdit={() => openShipment(shipment, true)} /></dd></div>
                    </dl>
                    <button type="button" className="detail-button" aria-label={`View details for ${shipment.reference}`}
                      onClick={() => openShipment(shipment)}>View details</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
      <dialog ref={dialogRef} className={dialogPage === "planner" ? "planner-dialog" : undefined}
        aria-labelledby="detail-title" onClose={() => setSelectedShipment(null)}>
        {selectedShipment && <>
          <div className="detail-head">
            <h2 id="detail-title">{dialogTitle} <bdi>{selectedShipment.reference}</bdi></h2>
            <button type="button" className="icon-button" aria-label="Close details"
              onClick={() => dialogRef.current?.close()}><X size={22} aria-hidden="true" /></button>
          </div>
          {dialogPage === "eta" && (
            <ShipmentArrivalForm shipment={selectedShipment} onSave={saveShipment}
              onCancel={() => dialogRef.current?.close()} />
          )}
          {dialogPage === "edit" && (
            <ShipmentEdit shipment={selectedShipment} onSave={saveShipment} onCancel={() => setDialogPage("details")} />
          )}
          {dialogPage === "planner" && <InspectionPlanner shipment={selectedShipment} />}
          {dialogPage === "details" && (
            <>
              <dl>
                <div><dt>Arrival</dt><dd><ShipmentArrival shipment={selectedShipment} onEdit={() => setDialogPage("eta")} /></dd></div>
                <div><dt>Cargo</dt><dd>{selectedShipment.cargo}</dd></div>
                <div><dt>Route</dt><dd>{selectedShipment.origin} / {selectedShipment.destination}</dd></div>
                <div><dt>Carrier</dt><dd><bdi>{selectedShipment.carrier}</bdi></dd></div>
                <div><dt>Status</dt><dd>{shipmentStates[selectedShipment.state]}</dd></div>
                {selectedClearance && <>
                  <div><dt>Discharged</dt><dd>{formatShipmentDate(selectedShipment.dischargedOn!)}</dd></div>
                  <div><dt>Clearance</dt><dd>{clearanceStates[selectedClearance]}</dd></div>
                </>}
              </dl>
              <div className="shipment-actions">
                <button type="button" className="detail-button save-eta" onClick={() => setDialogPage("edit")}>Edit Shipment</button>
                {!isDelivered(selectedShipment.state) &&
                  selectedShipment.destinationCountry === "QA" && selectedShipment.destination.trim().toLowerCase() === "hamad port" && (
                    <button type="button" className="detail-button planner-launch" onClick={() => setDialogPage("planner")}>
                      <CalendarClock size={18} aria-hidden="true" /> Inspection Planner
                    </button>
                )}
              </div>
            </>
          )}
        </>}
      </dialog>
    </>
  );
}
