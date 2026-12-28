"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, Pencil, Plus, QrCode, Search } from "lucide-react";
import toast from "react-hot-toast";
import ChallengeForm, { CATEGORIES, PageOptions } from "./ChallengeForm";
import PasswordModal from "./PasswordModal";
import QrModal from "./QrModal";
import UsersModal from "./UsersModal";
import { Pager, api, formatDate, inputClass, primaryButton, secondaryButton } from "./ui";

const noFilters = { page_id: "", district_id: "", category: "", status: "", added: "", search: "" };

const publicUrl = (page) => (page.is_challenge_page ? `/communities?communityId=${page.id}` : `/page/${page.id}`);

const count = (value) => value.toLocaleString("en-IN");

/** Totals for the challenges that match the filters. */
function Summary({ summary }) {
  const rate = summary.attempted ? Math.round((summary.completed / summary.attempted) * 100) : 0;
  const figures = [
    ["Users taking part", summary.users, "Different people"],
    ["Attempted", summary.attempted, "Challenges accepted"],
    ["In progress", summary.in_progress, "Accepted, not finished"],
    ["Completed", summary.completed, summary.attempted ? `${rate}% of attempts` : "None yet"],
    ["Points given", summary.points, "For completed challenges"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {figures.map(([label, value, note]) => (
        <div key={label} className="flex flex-col rounded-xl border border-slate-200 bg-white px-4 py-3">
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="text-2xl font-semibold">{count(value)}</dd>
          <dd className="text-xs text-slate-600">{note}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A number in the list; opens the users behind it unless it is zero. */
function UsersCount({ value, label, title, onClick }) {
  if (!value) return <span className="text-slate-500">0</span>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${count(value)} ${label}: ${title}. Show users`}
      className="rounded font-medium text-indigo-700 underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
    >
      {count(value)}
    </button>
  );
}

export default function AdminPanel({ admin }) {
  const [pages, setPages] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [filters, setFilters] = useState(noFilters);
  const [searchText, setSearchText] = useState("");
  const [sort, setSort] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [result, setResult] = useState(null); // { challenges, total, page, pages }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // a challenge, or "new"
  const [qrFor, setQrFor] = useState(null);
  const [usersFor, setUsersFor] = useState(null); // { challenge, status }
  const [changingPassword, setChangingPassword] = useState(false);
  const latestRequest = useRef(0);

  const changeFilters = (values) => {
    setFilters((f) => ({ ...f, ...values }));
    setPageNumber(1);
  };

  const loadPages = useCallback(async () => {
    try {
      setPages((await api("pages")).pages);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const loadChallenges = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    const params = new URLSearchParams(Object.entries({ ...filters, sort, page: pageNumber }).filter(([, value]) => value));
    try {
      const data = await api(`challenges?${params}`);
      if (request !== latestRequest.current) return; // a newer search is on its way
      setResult(data);
      setError("");
    } catch (err) {
      if (request === latestRequest.current) setError(err.message);
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [filters, sort, pageNumber]);

  useEffect(() => {
    loadPages();
  }, [loadPages]);

  useEffect(() => {
    loadChallenges();
  }, [loadChallenges]);

  // Search a moment after typing stops
  useEffect(() => {
    if (searchText === filters.search) return;
    const timer = setTimeout(() => changeFilters({ search: searchText }), 350);
    return () => clearTimeout(timer);
  }, [searchText, filters.search]);

  useEffect(() => {
    if (!filters.page_id) return setDistricts([]);
    let current = true;
    api(`pages/${filters.page_id}/districts`)
      .then((data) => current && setDistricts(data.districts))
      .catch(() => current && setDistricts([]));
    return () => {
      current = false;
    };
  }, [filters.page_id]);

  const replaceRow = (challenge) =>
    setResult((r) => r && { ...r, challenges: r.challenges.map((c) => (c.id === challenge.id ? challenge : c)) });

  const toggleActive = async (challenge) => {
    try {
      const { challenge: saved } = await api(`challenges/${challenge.id}`, {
        method: "PATCH",
        body: { is_active: !challenge.is_active },
      });
      replaceRow(saved);
      toast.success(saved.is_active ? "Shown on the map" : "Hidden from the map");
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSaved = (challenge, isNew) => {
    setEditing(null);
    if (!isNew) return replaceRow(challenge);
    // Show the new challenge at the top of its page's list
    setSearchText("");
    setFilters({ ...noFilters, page_id: String(challenge.page_id) });
    setSort("");
    setPageNumber(1);
    loadPages();
    if (challenge.verification === "qr") setQrFor(challenge);
  };

  const logOut = async () => {
    await api("auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/admin/login";
  };

  const selectedPage = pages.find((p) => String(p.id) === filters.page_id);
  const filtered = Object.values(filters).some(Boolean);

  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="font-semibold">Mapogram admin</p>
            <p className="text-xs text-slate-600">{admin.email}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setChangingPassword(true)} className={secondaryButton}>
              Change password
            </button>
            <button type="button" onClick={logOut} className={secondaryButton}>
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Challenges</h1>
            {result && (
              <p className="text-sm text-slate-600">
                {result.total.toLocaleString("en-IN")} {result.total === 1 ? "challenge" : "challenges"}
                {filtered ? " found" : " on all pages"}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {selectedPage && (
              <a href={publicUrl(selectedPage)} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
                <ExternalLink className="h-4 w-4" /> View map
              </a>
            )}
            <button type="button" onClick={() => setEditing("new")} disabled={!pages.length} className={primaryButton}>
              <Plus className="h-4 w-4" /> Create challenge
            </button>
          </div>
        </div>

        {result && <Summary summary={result.summary} />}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              aria-label="Search by title"
              placeholder="Search by title"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className={`${inputClass} pl-9`}
            />
          </div>
          <select
            aria-label="Page"
            value={filters.page_id}
            onChange={(e) => changeFilters({ page_id: e.target.value, district_id: "" })}
            className={inputClass}
          >
            <option value="">All pages</option>
            <PageOptions pages={pages} />
          </select>
          <select
            aria-label="District"
            value={filters.district_id}
            onChange={(e) => changeFilters({ district_id: e.target.value })}
            disabled={!districts.length}
            className={inputClass}
          >
            <option value="">All districts</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Category"
            value={filters.category}
            onChange={(e) => changeFilters({ category: e.target.value })}
            className={inputClass}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
          <select
            aria-label="Status"
            value={filters.status}
            onChange={(e) => changeFilters({ status: e.target.value })}
            className={inputClass}
          >
            <option value="">On and off</option>
            <option value="active">On</option>
            <option value="off">Off</option>
          </select>
          <select
            aria-label="Added by"
            value={filters.added}
            onChange={(e) => changeFilters({ added: e.target.value })}
            className={inputClass}
          >
            <option value="">Added by anyone</option>
            <option value="panel">Added in this panel</option>
          </select>
          <select
            aria-label="Sort by"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPageNumber(1);
            }}
            className={inputClass}
          >
            <option value="">Newest first</option>
            <option value="attempted">Most attempted</option>
            <option value="completed">Most completed</option>
          </select>
        </div>

        {error && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
            <button type="button" onClick={loadChallenges} className="font-medium underline">
              Try again
            </button>
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[1040px] text-left text-sm" aria-busy={loading}>
            <thead className="border-b border-slate-200 bg-slate-50 whitespace-nowrap text-xs text-slate-600">
              <tr>
                <th className="px-3 py-3 font-medium">Challenge</th>
                <th className="px-3 py-3 font-medium">Category</th>
                <th className="px-3 py-3 text-right font-medium">Points</th>
                <th className="px-3 py-3 text-right font-medium">Attempted</th>
                <th className="px-3 py-3 text-right font-medium">In progress</th>
                <th className="px-3 py-3 text-right font-medium">Completed</th>
                <th className="px-3 py-3 font-medium">Created by</th>
                <th className="px-3 py-3 font-medium">On map</th>
                <th className="px-3 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y divide-slate-100 ${loading && result ? "opacity-50" : ""}`}>
              {result?.challenges.map((challenge) => (
                <tr key={challenge.id}>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                        {challenge.image_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={challenge.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium">{challenge.title}</p>
                        <p className="text-xs text-slate-600">
                          {[challenge.district_name, challenge.page_name].filter(Boolean).join(", ")}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">{challenge.category}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{challenge.reward_points}</td>
                  {[
                    ["attempted", "", "attempted"],
                    ["in_progress", "in_progress", "in progress"],
                    ["completed", "completed", "completed"],
                  ].map(([key, status, label]) => (
                    <td key={key} className="px-3 py-3 text-right tabular-nums">
                      <UsersCount
                        value={challenge.progress[key]}
                        label={label}
                        title={challenge.title}
                        onClick={() => setUsersFor({ challenge, status })}
                      />
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-3 py-3">
                    {challenge.created_by_name || <span className="text-slate-500">Not recorded</span>}
                    <p className="text-xs text-slate-600">{formatDate(challenge.created_at)}</p>
                  </td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={challenge.is_active}
                      aria-label={`Show ${challenge.title} on the map`}
                      onClick={() => toggleActive(challenge)}
                      className={`relative h-6 w-11 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 ${
                        challenge.is_active ? "bg-indigo-600" : "bg-slate-300"
                      }`}
                    >
                      <span
                        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          challenge.is_active ? "translate-x-5" : ""
                        }`}
                      />
                    </button>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex justify-end gap-2">
                      {challenge.verification === "qr" && (
                        <button type="button" onClick={() => setQrFor(challenge)} className={`${secondaryButton} px-3 py-1.5`}>
                          <QrCode className="h-4 w-4" /> QR code
                        </button>
                      )}
                      <button type="button" onClick={() => setEditing(challenge)} className={`${secondaryButton} px-3 py-1.5`}>
                        <Pencil className="h-4 w-4" /> Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!result && loading && (
            <div className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          )}
          {result && !result.total && (
            <p className="px-4 py-16 text-center text-sm text-slate-600">
              {filtered ? "No challenges match these filters." : "No challenges yet. Create the first one."}
            </p>
          )}
        </div>

        {result && <Pager page={result.page} pages={result.pages} disabled={loading} onChange={setPageNumber} />}
      </main>

      {editing && (
        <ChallengeForm
          challenge={editing === "new" ? null : editing}
          pages={pages}
          initialPageId={filters.page_id}
          initialDistrictId={filters.district_id}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
          onDistrictAdded={loadPages}
        />
      )}
      {qrFor && <QrModal challenge={qrFor} onClose={() => setQrFor(null)} />}
      {usersFor && (
        <UsersModal
          challenge={usersFor.challenge}
          initialStatus={usersFor.status}
          onClose={() => setUsersFor(null)}
        />
      )}
      {changingPassword && <PasswordModal onClose={() => setChangingPassword(false)} />}
    </>
  );
}
