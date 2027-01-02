"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ImagePlus, Loader2, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { BASE_IMG_URL } from "@/lib/map/constants";
import { ImageUploadService } from "@/utils/imageUploadService";
import DistrictModal from "./DistrictModal";
import { Field, Modal, api, inputClass, primaryButton, secondaryButton } from "./ui";

const MapLocationPicker = dynamic(() => import("@/app/_components/MapLocationPicker"), { ssr: false });

export const CATEGORIES = ["Challenges", "Places", "Food", "Activity", "Events"];

const blank = {
  page_id: "",
  district_id: "",
  title: "",
  description: "",
  category: "Challenges",
  image_url: "",
  logo_url: "",
  reward_points: "100",
  entry_points: "0",
  latitude: "",
  longitude: "",
  radius_meters: "20",
  price: "",
  food_name: "",
  rating: "",
  tags: "",
  duration: "",
  hours: "",
  event_date: "",
  is_active: true,
};

const toForm = (challenge) => {
  const d = challenge.details || {};
  const str = (value) => (value === null || value === undefined ? "" : String(value));
  return {
    ...blank,
    ...Object.fromEntries(
      ["page_id", "district_id", "title", "description", "category", "image_url", "logo_url", "reward_points",
        "entry_points", "latitude", "longitude", "radius_meters"].map((key) => [key, str(challenge[key])])
    ),
    ...Object.fromEntries(
      ["price", "food_name", "rating", "duration", "hours", "event_date"].map((key) => [key, str(d[key])])
    ),
    tags: Array.isArray(d.tags) ? d.tags.join(", ") : "",
    is_active: challenge.is_active,
  };
};

/** Page picker used by the form and the list filter. */
export function PageOptions({ pages }) {
  const label = (page) => `${page.name} (${page.type || `@${page.username}`})`;
  const group = (title, list) =>
    list.length > 0 && (
      <optgroup label={title}>
        {list.map((page) => (
          <option key={page.id} value={page.id}>
            {label(page)}
          </option>
        ))}
      </optgroup>
    );
  return (
    <>
      {group("Challenge pages", pages.filter((p) => p.is_challenge_page))}
      {group("Other pages", pages.filter((p) => !p.is_challenge_page))}
    </>
  );
}

export default function ChallengeForm({ challenge, pages, initialPageId, initialDistrictId, onClose, onSaved, onDistrictAdded }) {
  const [form, setForm] = useState(() =>
    challenge ? toForm(challenge) : { ...blank, page_id: initialPageId || "", district_id: initialDistrictId || "" }
  );
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState("");
  const [districts, setDistricts] = useState(null); // null while loading
  const [addingDistrict, setAddingDistrict] = useState(false);
  const [uploading, setUploading] = useState(null); // "image_url" | "logo_url"
  const [saving, setSaving] = useState(false);

  const update = (values) => {
    setForm((f) => ({ ...f, ...values }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([key]) => !(key in values))));
  };
  const bind = (key) => ({ value: form[key], onChange: (e) => update({ [key]: e.target.value }) });

  const page = pages.find((p) => String(p.id) === String(form.page_id));
  const district = districts?.find((d) => String(d.id) === String(form.district_id));

  useEffect(() => {
    if (!form.page_id) return setDistricts([]);
    let current = true;
    setDistricts(null);
    api(`pages/${form.page_id}/districts`)
      .then((data) => current && setDistricts(data.districts))
      .catch((err) => current && (setDistricts([]), setMessage(err.message)));
    return () => {
      current = false;
    };
  }, [form.page_id]);

  const mapCenter = useMemo(
    () => (district?.latitude != null ? { lat: district.latitude, lng: district.longitude } : undefined),
    [district]
  );

  const upload = async (key, file) => {
    if (!file) return;
    const check = ImageUploadService.validateImageFile(file);
    if (!check.valid) return setErrors((e) => ({ ...e, [key]: check.error }));
    setUploading(key);
    const result = await ImageUploadService.uploadToCPanel(file);
    setUploading(null);
    if (result?.success) update({ [key]: BASE_IMG_URL + result.filePath });
    else setErrors((e) => ({ ...e, [key]: result?.error || "Upload failed" }));
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const { challenge: saved } = await api(challenge ? `challenges/${challenge.id}` : "challenges", {
        method: challenge ? "PATCH" : "POST",
        body: form,
      });
      toast.success(challenge ? "Challenge saved" : "Challenge created");
      onSaved(saved, !challenge);
    } catch (err) {
      setErrors(err.errors || {});
      setMessage(err.message);
      setSaving(false);
    }
  };

  const imageField = (key, label, optional) => (
    <Field label={label} optional={optional} error={errors[key]} hint="Upload a JPEG, PNG or WebP (5 MB at most), or paste a link">
      {(props) => (
        <div className="flex items-center gap-3">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
            {form[key] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form[key]} alt="" className="h-full w-full object-cover" />
            ) : (
              <ImagePlus className="h-5 w-5 text-slate-400" />
            )}
          </div>
          <input {...props} {...bind(key)} type="url" placeholder="https://" className={inputClass} />
          <label className={`${secondaryButton} shrink-0 cursor-pointer focus-within:ring-2 focus-within:ring-indigo-400`}>
            {uploading === key ? <Loader2 className="h-4 w-4 animate-spin" /> : "Upload"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={Boolean(uploading)}
              onChange={(e) => {
                upload(key, e.target.files[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      )}
    </Field>
  );

  const textField = (key, label, extra = {}) => (
    <Field label={label} optional error={errors[key]} hint={extra.hint}>
      {(props) => <input {...props} {...bind(key)} placeholder={extra.placeholder} className={inputClass} />}
    </Field>
  );

  const numberField = (key, label, hint) => (
    <Field label={label} error={errors[key]} hint={hint}>
      {(props) => <input {...props} {...bind(key)} type="number" min="0" step="1" inputMode="numeric" className={inputClass} />}
    </Field>
  );

  return (
    <Modal title={challenge ? "Edit challenge" : "Create challenge"} onClose={onClose} size="max-w-2xl" side>
      <form onSubmit={save} noValidate className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-8 overflow-y-auto p-5">
          <section className="grid gap-4 sm:grid-cols-2">
            <Field label="Page" error={errors.page_id}>
              {(props) => (
                <select
                  {...props}
                  value={form.page_id}
                  onChange={(e) => update({ page_id: e.target.value, district_id: "" })}
                  className={inputClass}
                >
                  <option value="">Choose a page</option>
                  <PageOptions pages={pages} />
                </select>
              )}
            </Field>
            <Field
              label="District"
              error={errors.district_id}
              hint={page && districts?.length === 0 ? "This page has no districts yet. Add one first." : undefined}
            >
              {(props) => (
                <div className="flex gap-2">
                  <select {...props} {...bind("district_id")} disabled={!districts?.length} className={inputClass}>
                    <option value="">{districts === null ? "Loading…" : "Choose a district"}</option>
                    {districts?.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setAddingDistrict(true)}
                    disabled={!page}
                    title="Add a district to this page"
                    aria-label="Add a district to this page"
                    className={`${secondaryButton} px-3`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              )}
            </Field>
          </section>

          <section className="space-y-4">
            <Field label="Title" error={errors.title}>
              {(props) => <input {...props} {...bind("title")} maxLength={255} className={inputClass} />}
            </Field>
            <Field label="Description" hint="Shown as the rules of the challenge" error={errors.description}>
              {(props) => <textarea {...props} {...bind("description")} rows={4} maxLength={5000} className={inputClass} />}
            </Field>
            <Field label="Category" error={errors.category}>
              {(props) => (
                <select {...props} {...bind("category")} className={inputClass}>
                  {CATEGORIES.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              )}
            </Field>
            {imageField("image_url", "Image")}
            {imageField("logo_url", "Logo", true)}
          </section>

          <section className="grid gap-4 sm:grid-cols-3">
            {numberField("reward_points", "Points earned")}
            {numberField("entry_points", "Entry points", "0 shows as Free")}
            {numberField("radius_meters", "Distance (metres)", "How close the user must be to complete it")}
          </section>

          <section>
            <h3 className="mb-1 text-sm font-medium text-slate-700">Place</h3>
            <p className={`mb-2 text-xs ${errors.location ? "text-red-600" : "text-slate-500"}`}>
              {errors.location || "Click the map or search to set the exact place. “Show Route” leads here."}
            </p>
            <MapLocationPicker
              key={`${form.district_id}-${mapCenter ? "ready" : "loading"}`}
              latitude={form.latitude}
              longitude={form.longitude}
              defaultCenter={mapCenter}
              onLocationChange={(latitude, longitude) => {
                update({ latitude, longitude });
                setErrors(({ location, ...rest }) => rest);
              }}
            />
          </section>

          <section>
            <h3 className="mb-3 text-sm font-medium text-slate-700">Extra details on the card</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              {textField("price", "Price", { placeholder: "₹250" })}
              {textField("rating", "Rating", { placeholder: "4.5", hint: "From 0 to 5" })}
              {form.category === "Food" && textField("food_name", "Dish name")}
              {textField("tags", "Tags", { placeholder: "Heritage, Family", hint: "Separate with commas" })}
              {textField("duration", "Duration", { placeholder: "2 hours" })}
              {textField("hours", "Opening hours", { placeholder: "9 AM to 6 PM" })}
              {textField("event_date", "Event date", { placeholder: "12 Jan 2027" })}
            </div>
          </section>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => update({ is_active: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
            />
            Show this challenge on the map
          </label>
        </div>

        <div className="flex items-center gap-3 border-t border-slate-200 px-5 py-4">
          <p role="alert" className="flex-1 text-sm text-red-600">
            {message}
          </p>
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" disabled={saving || Boolean(uploading)} className={primaryButton}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {challenge ? "Save changes" : "Create challenge"}
          </button>
        </div>
      </form>

      {addingDistrict && page && (
        <DistrictModal
          page={page}
          onClose={() => setAddingDistrict(false)}
          onAdded={(added) => {
            setDistricts((list) => [...(list || []), added].sort((a, b) => a.name.localeCompare(b.name)));
            update({ district_id: String(added.id) });
            setAddingDistrict(false);
            onDistrictAdded();
          }}
        />
      )}
    </Modal>
  );
}
