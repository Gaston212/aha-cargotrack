"use client";
import { useEffect, useState } from "react";
import type { RecordName, WorkspaceRecord, WorkspaceRecords } from "./workspace-records";

export function useRecords<T extends WorkspaceRecord["snapshot"]>(name: RecordName, source?: WorkspaceRecords) {
  const [record, setRecord] = useState<WorkspaceRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const localKey = `aha-cargotrack-demo-${name}`;

  async function load() {
    setError("");
    setBusy(true);
    try {
      const stored = source ? await source.loadRecord(name) : JSON.parse(localStorage.getItem(localKey) ?? "null");
      setRecord(stored ?? { name, revision: 1, snapshot: [] });
    } catch {
      setError("Could not load this section. If this is a new deployment, apply the workspace records SQL migration.");
    } finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [name]);

  async function save(snapshot: T) {
    if (!record || busy) return false;
    setError("");
    setBusy(true);
    try {
      const result = source ? await source.saveRecord({ ...record, snapshot }) : { ...record, snapshot };
      if (!source) localStorage.setItem(localKey, JSON.stringify(result));
      setRecord(result);
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save the changes.");
      return false;
    } finally { setBusy(false); }
  }
  return { rows: (record?.snapshot ?? []) as T, ready: Boolean(record), busy, error, load, save };
}
