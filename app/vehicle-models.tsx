"use client";

import { Plus, Trash2 } from "lucide-react";

export type ModelInput = { model: string; quantity: string };
export type VehicleModel = { model: string; quantity: number };

export function readVehicleModels(primary: ModelInput, extra: ModelInput[]) {
  const entries = [primary, ...extra].filter(({ model, quantity }) => model.trim() || quantity);
  if (entries.some(({ model, quantity }) => !model.trim() || !Number.isSafeInteger(Number(quantity)) || Number(quantity) <= 0)) return null;
  const grouped = new Map<string, VehicleModel>();
  for (const entry of entries) {
    const key = entry.model.trim().toLowerCase();
    const previous = grouped.get(key);
    grouped.set(key, { model: previous?.model ?? entry.model.trim(), quantity: (previous?.quantity ?? 0) + Number(entry.quantity) });
  }
  return [...grouped.values()];
}

export function AdditionalVehicleModels({ entries, onChange, list }: { entries: ModelInput[]; onChange: (entries: ModelInput[]) => void; list?: string }) {
  return <div className="intake-models">
    {entries.map((entry, index) => <div className="intake-invoice" key={index}>
      <label>Additional model<input list={list} value={entry.model} onChange={(event) => {
        onChange(entries.map((item, position) => position === index ? { ...item, model: event.target.value } : item));
      }} /></label>
      <label>Vehicle quantity<input type="number" min="1" value={entry.quantity} onChange={(event) => {
        onChange(entries.map((item, position) => position === index ? { ...item, quantity: event.target.value } : item));
      }} /></label>
      <button type="button" className="icon-button" aria-label={`Remove model ${index + 2}`}
        onClick={() => onChange(entries.filter((_, position) => position !== index))}><Trash2 size={17} aria-hidden="true" /></button>
    </div>)}
    <button type="button" className="detail-button intake-inline-button" onClick={() => onChange([...entries, { model: "", quantity: "" }])}>
      <Plus size={16} aria-hidden="true" /> Add model
    </button>
  </div>;
}
