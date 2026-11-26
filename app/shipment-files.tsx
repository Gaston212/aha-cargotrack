"use client";

import { useEffect, useState } from "react";

export type ShipmentFilesAccess = {
  uploadAttachment: (reference: string, file: File) => Promise<void>;
  listAttachments: (reference: string) => Promise<string[]>;
  downloadAttachment: (reference: string, path: string) => Promise<void>;
};

async function openFileStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("aha-cargotrack-drafts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function restoreDraftFiles(key: string): Promise<File[]> {
  const database = await openFileStore();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction("files", "readonly").objectStore("files").get(key);
      request.onsuccess = () => resolve(request.result ?? []);
      request.onerror = () => reject(request.error);
    });
  } finally { database.close(); }
}

export async function storeDraftFiles(key: string, files: File[]) {
  const database = await openFileStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction("files", "readwrite");
      const entry = transaction.objectStore("files");
      if (files.length) entry.put(files, key); else entry.delete(key);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { database.close(); }
}

export const pendingAttachmentKey = (userId: string, reference: string) => `pending-upload:${userId}:${reference}`;

export function ShipmentFiles({ source, reference, userId, canEdit }: {
  source: ShipmentFilesAccess; reference: string; userId: string; canEdit: boolean;
}) {
  const [files, setFiles] = useState<string[]>([]);
  const [pending, setPending] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = pendingAttachmentKey(userId, reference);

  useEffect(() => {
    let active = true;
    void source.listAttachments(reference).then((items) => { if (active) setFiles(items); })
      .catch(() => { if (active) setError("Could not load the private shipment documents."); });
    if (canEdit) void restoreDraftFiles(key).then((items) => { if (active) setPending(items); }).catch(() => {});
    return () => { active = false; };
  }, [reference, key, canEdit]);

  async function upload(originals: File[]) {
    if (!canEdit || !originals.length || busy) return;
    setBusy(true); setError("");
    try {
      const results = await Promise.allSettled(originals.map((file) => source.uploadAttachment(reference, file)));
      const failed = originals.filter((_, index) => results[index].status === "rejected");
      const remaining = [...pending.filter((file) => !originals.includes(file)), ...failed];
      setPending(remaining);
      await storeDraftFiles(key, remaining).catch(() => {});
      if (failed.length) setError("Some files could not be attached. Retry the remaining originals.");
      setFiles(await source.listAttachments(reference));
    } catch {
      setError("Could not refresh the attached documents.");
    } finally { setBusy(false); }
  }

  return <section className="shipment-file-list">
    <h3>Attached documents</h3>
    {files.map((file) => <button key={file} type="button" className="shipment-title-button" onClick={async () => {
      try { await source.downloadAttachment(reference, file); }
      catch { setError("Could not download this document."); }
    }}>{file.slice(file.indexOf("_") + 1)}</button>)}
    {!files.length && <p>No originals attached.</p>}
    {canEdit && <label>Attach original files<input type="file" multiple disabled={busy}
      accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.csv,.txt" onChange={(event) => {
        void upload(Array.from(event.target.files ?? [])); event.target.value = "";
      }} /></label>}
    {pending.length > 0 && canEdit && <button type="button" className="detail-button" disabled={busy}
      onClick={() => void upload(pending)}>Retry {pending.length} pending file{pending.length === 1 ? "" : "s"}</button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
