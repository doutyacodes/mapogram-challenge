"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Field, api, inputClass, primaryButton } from "./ui";

export default function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("auth/login", { method: "POST", body: { email, password } });
      window.location.href = "/admin";
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-900 p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl bg-white p-6 shadow-xl">
        <div>
          <h1 className="text-xl font-semibold">Mapogram admin</h1>
          <p className="mt-1 text-sm text-slate-600">Log in to manage challenges.</p>
        </div>
        <Field label="Email">
          {(props) => (
            <input
              {...props}
              type="email"
              autoComplete="username"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <Field label="Password">
          {(props) => (
            <input
              {...props}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <p role="alert" className="text-sm text-red-600 empty:hidden">
          {error}
        </p>
        <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Log in
        </button>
      </form>
    </main>
  );
}
