"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { Field, Modal, api, inputClass, primaryButton, secondaryButton } from "./ui";

export default function PasswordModal({ onClose }) {
  const [form, setForm] = useState({ current: "", next: "", repeat: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (form.next !== form.repeat) return setError("The new passwords do not match");
    setBusy(true);
    setError("");
    try {
      await api("auth/password", { method: "POST", body: { current_password: form.current, new_password: form.next } });
      toast.success("Password changed");
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const input = (key, autoComplete) =>
    function PasswordInput(props) {
      return (
        <input
          {...props}
          type="password"
          required
          autoComplete={autoComplete}
          value={form[key]}
          onChange={set(key)}
          className={inputClass}
        />
      );
    };

  return (
    <Modal title="Change password" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 p-5">
        <Field label="Current password">{input("current", "current-password")}</Field>
        <Field label="New password" hint="At least 10 characters">
          {input("next", "new-password")}
        </Field>
        <Field label="New password again">{input("repeat", "new-password")}</Field>
        <p role="alert" className="text-sm text-red-600 empty:hidden">
          {error}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={primaryButton}>
            Change password
          </button>
        </div>
      </form>
    </Modal>
  );
}
