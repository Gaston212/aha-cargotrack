"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { IntermediatePort } from "./shipments";

const emptyPort = { port: "", eta: "" };

export function readIntermediatePorts(rows: IntermediatePort[]): IntermediatePort[] | null {
  const ports = rows.map((row) => ({ ...row, port: row.port.trim() })).filter(({ port, eta }) => port || eta);
  return ports.every(({ port, eta }) => port && eta) ? ports : null;
}

export function IntermediatePortsFields({ initial, first, onChangeFirst, focus }: {
  initial?: IntermediatePort[];
  first?: IntermediatePort;
  onChangeFirst?: (first: IntermediatePort) => void;
  focus?: boolean;
}) {
  const [ports, setPorts] = useState(() => (initial?.length ? initial : [emptyPort])
    .map((entry, index) => ({ ...entry, key: index })));
  const [nextKey, setNextKey] = useState(ports.length);
  return <div className="route-stop-fields full-field">
    {ports.map((stored, index) => {
      const row = (!index && first) || stored;
      function update(fields: Partial<IntermediatePort>) {
        const next = { ...row, ...fields };
        if (!index && onChangeFirst) onChangeFirst(next);
        else setPorts((current) => current.map((entry) => entry.key === stored.key ? { ...entry, ...next } : entry));
      }
      return <div className="intake-invoice" key={stored.key}>
        <label>{index ? `Intermediate port ${index + 1}` : "Intermediate port"}
          <input name="port" value={row.port} placeholder="e.g. Khalifa Port" maxLength={100}
            autoFocus={!index && focus} onChange={(event) => update({ port: event.target.value })} />
        </label>
        <label>Port ETA<input name="portEta" type="date" value={row.eta} onChange={(event) => update({ eta: event.target.value })} /></label>
        {index > 0 && <button type="button" className="icon-button" aria-label={`Remove port ${index + 1}`}
          onClick={() => setPorts((current) => current.filter((entry) => entry.key !== stored.key))}><Trash2 size={16} aria-hidden="true" /></button>}
      </div>;
    })}
    <button type="button" className="detail-button intake-inline-button"
      onClick={() => { setPorts([...ports, { ...emptyPort, key: nextKey }]); setNextKey(nextKey + 1); }}><Plus size={16} aria-hidden="true" /> Add intermediate port</button>
  </div>;
}
