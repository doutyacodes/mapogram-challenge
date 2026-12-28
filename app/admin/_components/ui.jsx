"use client";

// Small building blocks shared by the admin screens
import { useId } from "react";
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 " +
  "focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-100 " +
  "aria-[invalid=true]:border-red-500";

const buttonBase =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-colors " +
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 " +
  "disabled:cursor-not-allowed disabled:opacity-60";
export const primaryButton = `${buttonBase} bg-indigo-600 text-white hover:bg-indigo-700`;
export const secondaryButton = `${buttonBase} border border-slate-300 bg-white text-slate-700 hover:bg-slate-100`;

/** Label + control + hint / error. `children` gets the props that tie them together. */
export function Field({ label, hint, error, optional, children, className = "" }) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
        {optional && <span className="font-normal text-slate-500"> (optional)</span>}
      </label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": note ? `${id}-note` : undefined })}
      {note && (
        <p id={`${id}-note`} className={`mt-1 text-xs ${error ? "text-red-600" : "text-slate-500"}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Modal({ title, onClose, children, size = "max-w-md", side = false }) {
  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-slate-900/50" aria-hidden="true" />
      <div className={`fixed inset-0 flex ${side ? "justify-end" : "items-center justify-center p-4"}`}>
        <DialogPanel
          className={`flex w-full flex-col bg-white shadow-xl ${size} ${side ? "h-full" : "max-h-full rounded-xl"}`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {children}
        </DialogPanel>
      </div>
    </Dialog>
  );
}

export const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

/** Previous / next buttons under a list. Shows nothing when there is only one page. */
export function Pager({ page, pages, disabled, onChange }) {
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center justify-end gap-3 text-sm" aria-label="Pages of results">
      <span className="text-slate-600">
        Page {page} of {pages}
      </span>
      <button
        type="button"
        aria-label="Previous page"
        disabled={page <= 1 || disabled}
        onClick={() => onChange(page - 1)}
        className={`${secondaryButton} px-3`}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= pages || disabled}
        onClick={() => onChange(page + 1)}
        className={`${secondaryButton} px-3`}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </nav>
  );
}

/** Call the admin API. Throws an Error with the server's message (and .errors per field). */
export async function api(path, { method = "GET", body } = {}) {
  let res;
  try {
    res = await fetch(`/api/admin/${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("No connection. Please try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "auth/login") {
    window.location.href = "/admin/login"; // session ended
  }
  if (!res.ok) throw Object.assign(new Error(data.message || "Something went wrong"), { errors: data.errors });
  return data;
}
