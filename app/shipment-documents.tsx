"use client";

import { useState } from "react";
import { clearanceImpliesCanReceived, shipmentCanReceived, shipmentClearance, type Shipment } from "./shipments";

export function ShipmentDocumentFields({ shipment, canReceived, autoCanReceived, onCanChange, focusOriginal = false }: {
  shipment: Shipment;
  canReceived: boolean;
  autoCanReceived: boolean;
  onCanChange: (received: boolean) => void;
  focusOriginal?: boolean;
}) {
  return (
    <fieldset className="shipment-documents">
      <legend>Shipping Documents</legend>
      <label>
        <input type="checkbox" name="originalDocumentsReceived" defaultChecked={shipment.originalDocumentsReceived} autoFocus={focusOriginal} />
        Original Documents Received
      </label>
      <label>
        <input type="checkbox" checked={canReceived || autoCanReceived} disabled={autoCanReceived}
          onChange={(event) => onCanChange(event.target.checked)} />
        CAN Received
      </label>
      {autoCanReceived && <p>Marked as received because clearance has started.</p>}
    </fieldset>
  );
}

export function ShipmentDocumentsForm({ shipment, onSave, onCancel }: {
  shipment: Shipment;
  onSave: (changes: Pick<Shipment, "originalDocumentsReceived" | "canReceived">) => void;
  onCancel: () => void;
}) {
  const [canReceived, setCanReceived] = useState(shipmentCanReceived(shipment));
  const autoCanReceived = clearanceImpliesCanReceived(shipmentClearance(shipment));

  return (
    <form className="arrival-form" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      onSave({ originalDocumentsReceived: fields.has("originalDocumentsReceived"), canReceived: canReceived || autoCanReceived });
    }}>
      <ShipmentDocumentFields shipment={shipment} canReceived={canReceived} autoCanReceived={autoCanReceived}
        onCanChange={setCanReceived} focusOriginal />
      <div className="arrival-actions">
        <button type="button" className="detail-button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="detail-button save-eta">Save Documents</button>
      </div>
    </form>
  );
}
