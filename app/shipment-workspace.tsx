"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { ShipmentBoard } from "./shipment-board";
import { ShipTrackLogin } from "./shiptrack-login";
import { ShipTrackBrand } from "./shiptrack-ui";
import { normalizeShipment, type ShipmentSnapshot } from "./shipments";
import type { WorkspaceRecord } from "./workspace-records";

type ShipmentRow = {
  reference: string;
  revision: number;
  snapshot: ShipmentSnapshot;
};

type Database = {
  public: {
    Tables: {
      workspace_members: {
        Row: { user_id: string; role: "user" | "admin" };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      shipments: {
        Row: ShipmentRow & { id: number };
        Insert: { snapshot: ShipmentRow["snapshot"] };
        Update: { snapshot: ShipmentRow["snapshot"] };
        Relationships: [];
      };
      workspace_records: {
        Row: WorkspaceRecord;
        Insert: never;
        Update: Pick<WorkspaceRecord, "snapshot">;
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: Record<never, never>;
  };
};

type WorkspaceState =
  | { kind: "loading" | "denied" | "error" }
  | { kind: "ready"; canEdit: boolean; rows: ShipmentRow[] };

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const client = url && publishableKey ? createClient<Database>(url, publishableKey) : null;

export function ShipmentWorkspace() {
  return client ? <AuthenticatedWorkspace client={client} /> : <ShipmentBoard />;
}

function AuthenticatedWorkspace({ client }: { client: SupabaseClient<Database> }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [workspace, setWorkspace] = useState<WorkspaceState>({ kind: "loading" });
  const [loadedUser, setLoadedUser] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [actionError, setActionError] = useState("");
  const userId = session?.user.id;

  useEffect(() => {
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => subscription.unsubscribe();
  }, [client]);

  useEffect(() => {
    setWorkspace({ kind: "loading" });
    setLoadedUser("");
    if (!userId) return;
    let active = true;

    async function load(currentUserId: string) {
      try {
        const { data: member, error } = await client.from("workspace_members")
          .select("role").eq("user_id", currentUserId).maybeSingle();
        if (!active) return;
        if (error) throw error;
        if (!member) {
          setWorkspace({ kind: "denied" });
          return;
        }

        const rows: ShipmentRow[] = [];
        const batchSize = 500;
        for (let offset = 0; ; offset += batchSize) {
          const { data, error: shipmentsError } = await client.from("shipments")
            .select("reference, revision, snapshot").order("id").range(offset, offset + batchSize - 1);
          if (!active) return;
          if (shipmentsError) throw shipmentsError;
          rows.push(...data);
          if (data.length < batchSize) break;
        }

        setWorkspace({ kind: "ready", canEdit: member.role === "admin", rows });
      } catch {
        if (active) setWorkspace({ kind: "error" });
      } finally {
        if (active) setLoadedUser(currentUserId);
      }
    }

    void load(userId);
    return () => { active = false; };
  }, [client, userId, loadAttempt]);

  async function signOut() {
    const { error } = await client.auth.signOut({ scope: "local" });
    setActionError(error ? "Could not sign out. Try again." : "");
  }

  if (session === null) return <SignIn client={client} />;
  if (!session || loadedUser !== userId || workspace.kind === "loading") {
    return <div className="workspace-awaiting-session" aria-busy="true" />;
  }
  if (workspace.kind !== "ready") {
    return <WorkspaceMessage>
      <p>{workspace.kind === "denied" ? "This account does not have access to CargoTrack." : "Could not load the shipment workspace."}</p>
      {actionError && <p role="alert">{actionError}</p>}
      <div className="shipment-actions">
        <button className="detail-button" type="button" onClick={() => setLoadAttempt((count) => count + 1)}>Try again</button>
        <button className="detail-button" type="button" onClick={() => void signOut()}>Sign out</button>
      </div>
    </WorkspaceMessage>;
  }

  const username = session.user.email?.split("@")[0] || session.user.id;

  function audit(snapshot: ShipmentSnapshot, creating = false) {
    const now = new Date().toISOString();
    return { ...snapshot, ...(creating ? { createdBy: username, createdAt: now } : {}), updatedBy: username, updatedAt: now };
  }

  function discardRows(reference?: string) {
    setWorkspace((current) => current.kind === "ready"
      ? { ...current, rows: reference ? current.rows.filter((row) => row.reference !== reference) : [] }
      : current);
  }

  return <ShipmentBoard key={session.user.id} database={{
    shipments: workspace.rows.map((row) => normalizeShipment(row.snapshot, row.reference)),
    canEdit: workspace.canEdit,
    signOut,
    actionError,
    username,
    loadRecord: async (name) => {
      const { data, error } = await client.from("workspace_records").select("name, revision, snapshot").eq("name", name).single();
      if (error) throw new Error("The workspace records could not be loaded.");
      return data;
    },
    saveRecord: async ({ name, revision, snapshot }) => {
      const { data, error } = await client.from("workspace_records").update({ snapshot })
        .eq("name", name).eq("revision", revision).select("name, revision, snapshot").maybeSingle();
      if (error) throw new Error("The workspace changes could not be saved.");
      if (!data) throw new Error("Someone updated this list. Reload it before saving again.");
      return data;
    },
    changePassword: async (current, replacement) => {
      const email = session.user.email;
      if (!email) throw new Error("This account does not support password changes.");
      const verification = await client.auth.signInWithPassword({ email, password: current });
      if (verification.error) throw new Error("The current password could not be verified.");
      const { error } = await client.auth.updateUser({ password: replacement });
      if (error) throw new Error(error.message || "Could not change the password.");
    },
    save: async (shipment) => {
      const { reference, ...snapshot } = shipment;
      const existing = workspace.rows.find((row) => row.reference === reference);
      if (!existing || !workspace.canEdit) throw new Error("This shipment cannot be edited.");
      const { data, error } = await client.from("shipments").update({ snapshot: audit(snapshot) })
        .eq("reference", reference).eq("revision", existing.revision)
        .select("reference, revision, snapshot").maybeSingle();
      if (error) throw new Error("Could not save the shipment. Check your access and try again.");
      if (!data) throw new Error("This shipment changed in another session. Reload before saving to see the latest version.");
      setWorkspace((current) => current.kind === "ready"
        ? { ...current, rows: current.rows.map((row) => row.reference === reference ? data : row) }
        : current);
    },
    remove: async (reference) => {
      if (!workspace.canEdit) throw new Error("Admin access required.");
      const existing = workspace.rows.find((row) => row.reference === reference);
      if (!existing) throw new Error("This shipment is no longer in the register.");
      const { error, count } = await client.from("shipments").delete({ count: "exact" })
        .eq("reference", reference).eq("revision", existing.revision);
      if (error || count !== 1) throw new Error("Could not delete the shipment. Refresh the register and try again.");
      discardRows(reference);
    },
    removeAll: async () => {
      if (!workspace.canEdit) throw new Error("Admin access required.");
      const { error, count } = await client.from("shipments").delete({ count: "exact" }).gt("id", 0);
      if (error || (count === 0 && workspace.rows.length)) throw new Error("Could not delete the shipments. Refresh the register and try again.");
      discardRows();
    },
    create: async (snapshot) => {
      if (!workspace.canEdit) throw new Error("Admin access required.");
      const { data, error } = await client.from("shipments").insert({ snapshot: audit(snapshot, true) })
        .select("reference, revision, snapshot").single();
      if (error) throw new Error("Could not save the shipment. Check your access and try again.");
      setWorkspace((current) => current.kind === "ready" ? { ...current, rows: [...current.rows, data] } : current);
      return normalizeShipment(data.snapshot, data.reference);
    },
    createMany: async (snapshots) => {
      if (!workspace.canEdit) throw new Error("Admin access required.");
      const { data, error } = await client.from("shipments").insert(snapshots.map((snapshot) => ({ snapshot: audit(snapshot, true) })))
        .select("reference, revision, snapshot");
      if (error) throw new Error("Could not import shipments. The workbook was not saved.");
      setWorkspace((current) => current.kind === "ready" ? { ...current, rows: [...current.rows, ...data] } : current);
    },
  }} />;
}

function WorkspaceMessage({ children }: { children: React.ReactNode }) {
  return <main className="shiptrack-login">
    <section className="shiptrack-login-card shiptrack-auth-status">
      <h1><ShipTrackBrand /></h1>
      {children}
    </section>
  </main>;
}

function SignIn({ client }: { client: SupabaseClient<Database> }) {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const username = String(fields.get("username") ?? "").trim().toLowerCase();
    const password = String(fields.get("password") ?? "");
    if (!/^[a-z0-9][a-z0-9._-]{0,62}$/.test(username) || username.endsWith(".") || username.includes("..")) {
      setError("Enter a valid username using letters, numbers, dots, hyphens, or underscores.");
      return;
    }
    if (creating && password !== fields.get("confirmPassword")) {
      setError("Passwords do not match.");
      return;
    }
    const email = `${username}@aha-app.com`;
    setBusy(true);
    setError("");
    try {
      if (creating) {
        const inviteCode = String(fields.get("inviteCode") ?? "").trim().toLowerCase();
        const { data, error: signupError } = await client.auth.signUp({
          email, password, options: { data: { workspace_invite: inviteCode } },
        });
        if (signupError) {
          setError(signupError.code === "weak_password"
            ? "Choose a stronger password."
            : "Could not create the account. Check your invite code or try another username.");
        } else if (!data.session) {
          setError("Could not sign in after creating the account. Contact the CargoTrack administrator.");
        }
      } else {
        const { error: signInError } = await client.auth.signInWithPassword({ email, password });
        if (signInError) setError("Sign-in failed. Check your username and password and try again.");
      }
    } catch {
      setError("Could not reach the account service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <ShipTrackLogin creating={creating} busy={busy} error={error} onSubmit={submit} onModeChange={(next) => {
    setCreating(next);
    setError("");
  }} />;
}
