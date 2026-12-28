"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import toast from "react-hot-toast";
import { Field, Modal, api, inputClass, primaryButton, secondaryButton } from "./ui";

const DistrictGeofenceSelector = dynamic(() => import("@/components/community/DistrictGeofenceSelector"), { ssr: false });

/** Add a district (outline from OpenStreetMap) to a page. */
export default function DistrictModal({ page, onClose, onAdded }) {
  const [outline, setOutline] = useState(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const { district } = await api(`pages/${page.id}/districts`, {
        method: "POST",
        body: { name, geometry: outline.geojson?.geometry ?? outline.geojson },
      });
      toast.success(`${district.name} added to ${page.name}`);
      onAdded(district);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Add a district to ${page.name}`} onClose={onClose} size="max-w-2xl">
      <div className="space-y-4 overflow-y-auto p-5">
        <DistrictGeofenceSelector
          selectedGeofence={outline}
          onGeofenceSelect={(data) => {
            setOutline(data);
            if (data?.name) setName(data.name.replace(/ district$/i, ""));
          }}
        />
        {outline && (
          <Field label="Name shown on the map">
            {(props) => (
              <input {...props} value={name} maxLength={150} onChange={(e) => setName(e.target.value)} className={inputClass} />
            )}
          </Field>
        )}
        <p role="alert" className="text-sm text-red-600 empty:hidden">
          {error}
        </p>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Cancel
        </button>
        <button type="button" onClick={save} disabled={!outline || !name.trim() || busy} className={primaryButton}>
          Add district
        </button>
      </div>
    </Modal>
  );
}
