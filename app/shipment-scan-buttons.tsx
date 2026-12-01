import { Camera, FileUp } from "lucide-react";

export function ShipmentScanButtons({ document, reading, onFile }: {
  document: string;
  reading: boolean;
  onFile: (file?: File) => void;
}) {
  return <div className="intake-actions shipment-scan-actions">
    <label className="intake-file detail-button"><FileUp size={16} aria-hidden="true" /> Upload {document}
      <input type="file" disabled={reading} accept="application/pdf,image/*,.xlsx,.csv,.txt,.docx"
        onChange={(event) => { onFile(event.target.files?.[0]); event.target.value = ""; }} />
    </label>
    <label className="intake-file detail-button"><Camera size={16} aria-hidden="true" /> Scan {document}
      <input type="file" disabled={reading} accept="image/*" capture="environment"
        onChange={(event) => { onFile(event.target.files?.[0]); event.target.value = ""; }} />
    </label>
  </div>;
}
