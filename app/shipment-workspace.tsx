"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { ShipmentBoard } from "./shipment-board";
import type { Shipment } from "./shipments";

type ShipmentRow = {
  reference: string;
  revision: number;
  snapshot: Omit<Shipment, "reference">;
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
    return <WorkspaceMessage>Loading CargoTrack…</WorkspaceMessage>;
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

  return <ShipmentBoard key={session.user.id} database={{
    shipments: workspace.rows.map((row) => ({ ...row.snapshot, reference: row.reference })),
    canEdit: workspace.canEdit,
    signOut,
    actionError,
    save: async (shipment) => {
      const { reference, ...snapshot } = shipment;
      const existing = workspace.rows.find((row) => row.reference === reference);
      if (!existing || !workspace.canEdit) throw new Error("This shipment cannot be edited.");
      const { data, error } = await client.from("shipments").update({ snapshot })
        .eq("reference", reference).eq("revision", existing.revision)
        .select("reference, revision, snapshot").maybeSingle();
      if (error) throw new Error("Could not save the shipment. Check your access and try again.");
      if (!data) throw new Error("This shipment changed in another session. Reload before saving to see the latest version.");
      setWorkspace((current) => current.kind === "ready"
        ? { ...current, rows: current.rows.map((row) => row.reference === reference ? data : row) }
        : current);
    },
    create: async (draftReference) => {
      if (!workspace.canEdit) throw new Error("Admin access required.");
      const snapshot = {
        draftReference, cargo: "Vehicles", state: "transit", eta: "",
        origin: "", destination: "Hamad Port", destinationCountry: "QA", carrier: "",
      } satisfies Omit<Shipment, "reference">;
      const { data, error } = await client.from("shipments").insert({ snapshot })
        .select("reference, revision, snapshot").single();
      if (error) throw new Error("Could not save the draft. Check your access and try again.");
      setWorkspace((current) => current.kind === "ready" ? { ...current, rows: [...current.rows, data] } : current);
      return { ...data.snapshot, reference: data.reference };
    },
  }} />;
}

function WorkspaceMessage({ children }: { children: React.ReactNode }) {
  return <main className="frame workspace">
    <section className="manifest workspace-auth">
      <h1>AHA CargoTrack</h1>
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

  return <WorkspaceMessage>
    <h2>{creating ? "Create account" : "Sign in"}</h2>
    <form key={String(creating)} className="arrival-form" onSubmit={submit}>
      <label>Username<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={63} required /></label>
      <label>Password<input name="password" type="password" autoComplete={creating ? "new-password" : "current-password"} required /></label>
      {creating && <>
        <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" required /></label>
        <label>Invite code<input name="inviteCode" autoComplete="off" spellCheck={false} required /></label>
      </>}
      {error && <p className="arrival-error" role="alert">{error}</p>}
      <button className="detail-button save-eta" type="submit" disabled={busy}>
        {creating ? (busy ? "Creating account…" : "Create account") : (busy ? "Signing in…" : "Sign in")}
      </button>
      <button className="detail-button" type="button" disabled={busy} onClick={() => {
        setCreating(!creating);
        setError("");
      }}>{creating ? "Back to sign in" : "Have an invite code?"}</button>
    </form>
  </WorkspaceMessage>;
}
