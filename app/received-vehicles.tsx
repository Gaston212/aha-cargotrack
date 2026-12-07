"use client";

import { Fragment, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { PageHeading } from "./shiptrack-ui";
import { isDischarged, type Shipment } from "./shipments";
import { useRecords } from "./use-workspace-records";
import type { ManagedInput, VehicleClass, VehicleClassAssignment, WorkspaceRecords } from "./workspace-records";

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

const categories = [
  { key: "HCV", title: "HCV", description: "Heavy commercial vehicles" },
  { key: "LCV", title: "LCV", description: "Light commercial vehicles" },
  { key: "unclassified", title: "Unclassified", description: "Vehicle class pending" },
] as const;
type CategoryKey = typeof categories[number]["key"];
const number = new Intl.NumberFormat("en-QA");

export function receivedVehicleClass(model: string): CategoryKey {
  if (/\b(?:LCV|light commercial vehicles?)\b/i.test(model)) return "LCV";
  if (/\b(?:HCV|heavy commercial vehicles?)\b/i.test(model)) return "HCV";
  return "unclassified";
}

export function ReceivedVehicles({ shipments, onView, source, canEdit }: {
  shipments: Shipment[];
  onView: (shipment: Shipment) => void;
  source?: WorkspaceRecords;
  canEdit: boolean;
}) {
  const preferences = useRecords<(ManagedInput | VehicleClassAssignment)[]>("inputs", source);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryKey | "all">("all");
  const [expanded, setExpanded] = useState<string>();
  const { groups, total } = vehicleGroups(shipments.filter((shipment) => shipment.arrivedOn || shipment.dischargedOn || isDischarged(shipment.state)));
  const assignments = new Map(preferences.rows.flatMap((record) => record.kind === "Vehicle Class" ? [[record.key, record.value] as const] : []));
  const needle = query.trim().toLowerCase();
  const classified = categories.map((entry) => {
    const models = groups.filter(([key, group]) => (assignments.get(key) ?? receivedVehicleClass(group.model)) === entry.key);
    return { ...entry, models, quantity: models.reduce((sum, [, model]) => sum + model.quantity, 0) };
  });
  const active = classified.filter(({ key }) => category === "all" || key === category).map((entry) => ({
    ...entry, models: entry.models.filter(([, group]) => [group.brand, group.model, ...[...group.shipments]
      .flatMap((shipment) => shipment.vinNumbers ?? [])].some((value) => value.toLowerCase().includes(needle))),
  })).filter(({ models }) => models.length);

  async function assign(key: string, value: VehicleClass | "") {
    const next = preferences.rows.filter((record) => record.kind !== "Vehicle Class" || record.key !== key);
    if (value) next.push({ kind: "Vehicle Class", key, value });
    if (await preferences.save(next)) {
      if (category !== "all") setCategory(value || "all");
    }
  }

  return <div className="received-vehicles">
    <PageHeading title="Received Vehicles" actions={<label className="search"><Search size={17} aria-hidden="true" />
      <input aria-label="Search received vehicles" placeholder="Brand, model or VIN" value={query} onChange={(event) => setQuery(event.target.value)} />
    </label>} />
    <div className="received-summary" aria-label="Filter by vehicle class">
      <button type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>
        <span>Total vehicles received</span><strong>{number.format(total)}</strong>
      </button>
      {classified.map(({ key, title, description, quantity }) => <button key={key} type="button"
        aria-pressed={category === key} onClick={() => setCategory(key)}>
        <span>{title}</span><strong>{number.format(quantity)}</strong><small>{description}</small>
      </button>)}
    </div>
    {preferences.error && <p className="arrival-error" role="alert">{preferences.error} <button className="detail-button" type="button"
      onClick={() => void preferences.load()}>Retry</button></p>}
    {active.map(({ key: groupKey, title, description, models }) => <section key={groupKey} className="operations-panel received-group">
      <header><div><h2>{title}</h2><p>{description}</p></div>
        <strong>{number.format(models.reduce((sum, [, model]) => sum + model.quantity, 0))} received</strong></header>
      <div className="received-table-wrap">
        <table className="received-table" aria-label={`${title} received by model`}>
          <colgroup><col className="received-brand-col" /><col /><col className="received-count-col" />
            <col className="received-count-col" />{canEdit && <col className="received-class-col" />}<col className="received-vin-col" /></colgroup>
          <thead><tr>
            <th scope="col">Brand</th><th scope="col">Model</th><th scope="col">Vehicles</th>
            <th scope="col">Shipments</th>{canEdit && <th scope="col">Class</th>}<th scope="col">VINs</th>
          </tr></thead>
          <tbody>{models.map(([key, group]) => <Fragment key={key}>
            <tr>
              <td>{group.brand}</td><th scope="row">{group.model}</th>
              <td className="received-count">{number.format(group.quantity)}</td>
              <td>{number.format(group.shipments.size)}</td>
              {canEdit && <td><select aria-label={`Class for ${group.brand} ${group.model}`}
                value={assignments.get(key) ?? ""} disabled={!preferences.ready || preferences.busy}
                onChange={(event) => void assign(key, event.target.value as VehicleClass | "")}>
                <option value="">Auto</option><option value="HCV">HCV</option><option value="LCV">LCV</option>
              </select></td>}
              <td><button className="detail-button received-vin-button" type="button" aria-expanded={expanded === key}
                onClick={() => setExpanded(expanded === key ? undefined : key)}>
                {expanded === key ? "Hide VINs" : "Show VINs"} <ChevronDown size={15} aria-hidden="true" />
              </button></td>
            </tr>
            {expanded === key && <tr className="received-vin-row"><td colSpan={canEdit ? 6 : 5}>
              <ul>{[...group.shipments].map((shipment) => <li key={shipment.reference}>
                <button type="button" className="shipment-title-button" onClick={() => onView(shipment)}>{shipment.masterId || shipment.reference}</button>
                {(shipment.vehicleModels?.length ?? 0) > 1 && <span>VINs for the whole shipment</span>}
                {shipment.vinNumbers?.length ? <ul>{[...new Set(shipment.vinNumbers)].map((vin) => <li key={vin}><bdi>{vin}</bdi></li>)}</ul> : <span>No VINs recorded</span>}
              </li>)}</ul>
            </td></tr>}
          </Fragment>)}</tbody>
        </table>
      </div>
    </section>)}
    {!active.length && <p className="operations-panel">No received vehicles match this view.</p>}
  </div>;
}
