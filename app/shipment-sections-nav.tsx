"use client";

export function ShipmentSectionsNav({ sections }: {
  sections: readonly (readonly [id: string, label: string])[];
}) {
  return <nav className="shipment-section-nav" aria-label="Shipment sections">
    {sections.map(([id, label]) => <button key={id} type="button" onClick={(event) => {
      const section = event.currentTarget.closest("dialog")?.querySelector<HTMLElement>(`[data-section="${id}"]`);
      section?.scrollIntoView({ block: "start" });
      section?.focus({ preventScroll: true });
    }}>{label}</button>)}
  </nav>;
}
