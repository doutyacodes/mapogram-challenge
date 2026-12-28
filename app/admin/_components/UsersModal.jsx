"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Modal, Pager, api, formatDate } from "./ui";

const STATUS_LABEL = { in_progress: "In progress", completed: "Completed", failed: "Failed" };

/** The users who attempted a challenge, and how far each one got. */
export default function UsersModal({ challenge, initialStatus = "", onClose }) {
  const [status, setStatus] = useState(initialStatus);
  const [pageNumber, setPageNumber] = useState(1);
  const [data, setData] = useState(null); // { progress, users, total, page, pages }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    const params = new URLSearchParams({ page: pageNumber, ...(status && { status }) });
    setLoading(true);
    api(`challenges/${challenge.id}/users?${params}`)
      .then((result) => current && (setData(result), setError("")))
      .catch((err) => current && setError(err.message))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [challenge.id, status, pageNumber]);

  const progress = data?.progress ?? challenge.progress;
  const tabs = [
    ["", "Attempted", progress.attempted],
    ["in_progress", "In progress", progress.in_progress],
    ["completed", "Completed", progress.completed],
    ...(progress.failed ? [["failed", "Failed", progress.failed]] : []),
  ];

  return (
    <Modal title="Users" onClose={onClose} size="max-w-3xl">
      <div className="space-y-4 overflow-y-auto p-5">
        <div>
          <p className="font-medium">{challenge.title}</p>
          <p className="text-sm text-slate-600">
            {[challenge.district_name, challenge.page_name].filter(Boolean).join(", ")}
          </p>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by progress">
          {tabs.map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => {
                setStatus(value);
                setPageNumber(1);
              }}
              className={`rounded-full border px-3 py-1.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                status === value
                  ? "border-indigo-600 bg-indigo-50 font-medium text-indigo-800"
                  : "border-slate-300 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {label} <span className="tabular-nums">{count.toLocaleString("en-IN")}</span>
            </button>
          ))}
        </div>

        <p role="alert" className="text-sm text-red-600 empty:hidden">
          {error}
        </p>

        {!data && loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
          </div>
        ) : data?.users.length ? (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className={`w-full min-w-[600px] text-left text-sm ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Progress</th>
                  <th className="px-4 py-3 font-medium">Accepted</th>
                  <th className="px-4 py-3 font-medium">Completed</th>
                  <th className="px-4 py-3 text-right font-medium">Points</th>
                  <th className="px-4 py-3 font-medium">Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.users.map((user) => (
                  <tr key={user.user_id}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{user.name || user.username}</p>
                      <p className="text-xs text-slate-600">@{user.username}</p>
                    </td>
                    <td className="px-4 py-3">{STATUS_LABEL[user.status]}</td>
                    <td className="px-4 py-3">{formatDate(user.started_at)}</td>
                    <td className="px-4 py-3">{formatDate(user.completed_at) || "–"}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{user.points.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-3">
                      {user.proof_url ? (
                        <a
                          href={user.proof_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-indigo-700 underline underline-offset-2"
                        >
                          View
                        </a>
                      ) : (
                        "–"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          !error && (
            <p className="py-10 text-center text-sm text-slate-600">
              {status ? "No users with this progress." : "No one has accepted this challenge yet."}
            </p>
          )
        )}

        {data && <Pager page={data.page} pages={data.pages} disabled={loading} onChange={setPageNumber} />}
      </div>
    </Modal>
  );
}
