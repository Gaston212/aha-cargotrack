"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { PageHeading } from "./shiptrack-ui";
import { isDischarged, type Shipment } from "./shipments";

export function vehicleGroups(shipments: Shipment[]) {
  const groups = new Map<string, { brand: string; model: string; quantity: number; shipments: Set<Shipment> }>();
  let total = 0;
  for (const shipment of shipments) {
    if (shipment.cargo !== "Vehicles") continue;
    const quantity = shipment.cargoQuantity ?? 0;
    total += quantity;
    const models = shipment.vehicleModels?.length ? shipment.vehicleModels : [{ model: shipment.model ?? "", quantity }];
    for (const item of models) {
      const brand = shipment.brand?.trim() || "Unknown brand";
      const model = item.model.trim() || "Model missing";
      const key = JSON.stringify([brand.toLowerCase(), model.toLowerCase()]);
      const group = groups.get(key) ?? { brand, model, quantity: 0, shipments: new Set<Shipment>() };
      group.quantity += item.quantity;
      group.shipments.add(shipment);
      groups.set(key, group);
    }
  }
  return { total, groups: [...groups.entries()].sort(([, a], [, b]) => a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model)) };
}

export function ReceivedVehicles({ shipments, onView }: { shipments: Shipment[]; onView: (shipment: Shipment) => void }) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string>();
  const { groups, total } = vehicleGroups(shipments.filter((shipment) => shipment.arrivedOn || shipment.dischargedOn || isDischarged(shipment.state)));
  const needle = query.trim().toLowerCase();
  const visible = groups.filter(([, { brand, model, shipments }]) => [brand, model, ...[...shipments].flatMap((s) => s.vinNumbers ?? [])].some((value) => value.toLowerCase().includes(needle)));
  const number = new Intl.NumberFormat("en-QA");
  return <>
    <PageHeading title="Received Vehicles" actions={<label className="search"><Search size={17} aria-hidden="true" />
      <input aria-label="Search received vehicles" placeholder="Brand, model or VIN" value={query} onChange={(event) => setQuery(event.target.value)} />
    </label>} />
    <p className="operations-panel"><strong>{number.format(total)}</strong> total imported vehicles received</p>
    <div className="cheque-results">
      {visible.map(([key, group]) => <section key={key} className="operations-panel">
        <div className="cheque-row"><div><h2>{group.brand} · {group.model}</h2><p>{number.format(group.quantity)} {group.quantity === 1 ? "vehicle" : "vehicles"} · {number.format(group.shipments.size)} {group.shipments.size === 1 ? "shipment" : "shipments"}</p></div>
          <button type="button" className="detail-button" aria-expanded={expanded === key}
            onClick={() => setExpanded(expanded === key ? undefined : key)}>{expanded === key ? "Hide VINs" : "Show VINs"}</button></div>
        {expanded === key && <ul className="intake-review">
          {[...group.shipments].map((shipment) => <li key={shipment.reference}>
            <button type="button" className="shipment-title-button" onClick={() => onView(shipment)}>{shipment.masterId || shipment.reference}</button>
            {(shipment.vehicleModels?.length ?? 0) > 1 && <p>VINs for the whole shipment</p>}
            {shipment.vinNumbers?.length ? <ul>{[...new Set(shipment.vinNumbers)].map((vin) => <li key={vin}><bdi>{vin}</bdi></li>)}</ul> : <p>No VINs recorded</p>}
          </li>)}
        </ul>}
      </section>)}
      {!visible.length && <p>No received vehicles match this search.</p>}
    </div>
  </>;
}
