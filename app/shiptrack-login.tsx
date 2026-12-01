"use client";

import { useState, type FormEvent } from "react";
import { ShipTrackBrand } from "./shiptrack-ui";

export function ShipTrackLogin({ creating, busy, error, onModeChange, onSubmit }: {
  creating: boolean;
  busy: boolean;
  error: string;
  onModeChange: (creating: boolean) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [username, setUsername] = useState("");

  return <main className="shiptrack-login">
    <section className="shiptrack-login-card" aria-labelledby="login-title">
      <h1 id="login-title"><ShipTrackBrand /></h1>
      <p className="shiptrack-login-mode">{creating ? "Create Account" : "Secure Login"}</p>
      <div className="shiptrack-login-switch" aria-label="Account actions">
        <button type="button" aria-pressed={!creating} disabled={busy} onClick={() => onModeChange(false)}>Login</button>
        <button type="button" aria-pressed={creating} disabled={busy} onClick={() => onModeChange(true)}>Create Account</button>
      </div>
      <form key={String(creating)} className="shiptrack-login-fields" onSubmit={onSubmit}>
        <label htmlFor="login-username">Username</label>
        <input id="login-username" name="username" value={username} onChange={(event) => setUsername(event.target.value)}
          autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={63} required placeholder="User name" aria-describedby="login-username-hint" />
        <p id="login-username-hint">Use letters, numbers, dot, dash, or underscore only.</p>
        <label htmlFor="login-password">Password</label>
        <input id="login-password" name="password" type="password" autoComplete={creating ? "new-password" : "current-password"} required placeholder="Password" />
        {creating && <>
          <label htmlFor="login-confirmation">Confirm Password</label>
          <input id="login-confirmation" name="confirmPassword" type="password" autoComplete="new-password" required placeholder="Confirm password" />
          <label htmlFor="login-code">Invite Code</label>
          <input id="login-code" name="inviteCode" autoComplete="off" spellCheck={false} required placeholder="Enter Invite Code" />
        </>}
        {error && <p className="shiptrack-login-error" role="alert">{error}</p>}
        <button className="shiptrack-login-submit" type="submit" disabled={busy}>
          {creating ? (busy ? "Creating account…" : "Create Account") : (busy ? "Signing in…" : "Login")}
        </button>
        <button className="shiptrack-login-link" type="button" disabled={busy} onClick={() => onModeChange(!creating)}>
          {creating ? "Already have an account? Login" : "Need an account? Create one with invite code"}
        </button>
      </form>
    </section>
  </main>;
}
