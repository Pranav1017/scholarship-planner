"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useAuth } from "@/context/auth-context";
import { MatchedScholarship, runMatching } from "@/lib/matching-client";
import { FavoriteHeartButton } from "@/components/FavoriteHeartButton";
import { useRoadmap } from "@/context/roadmap-context";

function formatDeadline(deadline_at: string | null) {
  if (!deadline_at) return "Deadline not specified";
  const d = new Date(deadline_at);
  if (Number.isNaN(d.getTime())) return "Deadline not specified";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function ScholarshipsContent() {
  const { accessToken } = useAuth();
  const router = useRouter();
  const { isTracked, startTracking, selectTracked } = useRoadmap();

  const [scholarships, setScholarships] = useState<MatchedScholarship[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function load() {
      if (!accessToken) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const results = await runMatching(accessToken);
        if (!isMounted) return;
        setScholarships(results);
      } catch (err) {
        const message =
          (err as any)?.message ??
          "Failed to load matched scholarships. Please try again.";
        if (!isMounted) return;
        setError(message);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      isMounted = false;
    };
  }, [accessToken]);

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 pt-6 pb-12">
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900/80 p-6 shadow-lg shadow-slate-950/40">
        <h1 className="mb-2 text-2xl font-semibold text-slate-50">
          Matched Scholarships
        </h1>
        <p className="text-sm text-slate-400">
          These results are based on your saved eligibility profile. Update your
          profile at{" "}
          <Link
            href="/profile"
            className="font-semibold text-sky-400 hover:text-sky-300"
          >
            Profile
          </Link>{" "}
          to refine your matches.
        </p>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-6">
        {loading ? (
          <p className="text-sm text-slate-300">Running matching…</p>
        ) : error ? (
          <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        ) : scholarships.length === 0 ? (
          <p className="text-sm text-slate-300">
            No scholarships matched your current profile. Try broadening your
            eligibility details or check back later as more scholarships are
            added.
          </p>
        ) : (
          <ul className="space-y-4">
            {scholarships.map((s) => {
              const inProgress = isTracked(s.id);

              return (
                <li
                  key={s.id}
                  className="rounded-lg border border-slate-800 bg-slate-900/80 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-50">
                        {s.name}
                      </h2>
                      {s.provider && (
                        <p className="text-xs text-slate-400">{s.provider}</p>
                      )}
                    </div>
                    <div className="text-right text-xs text-slate-300">
                      <div>
                        {s.award_amount != null
                          ? `${s.currency} ${s.award_amount.toLocaleString()}`
                          : "Award varies"}
                      </div>
                      <div className="text-slate-400">
                        {formatDeadline(s.deadline_at)}
                      </div>
                    </div>
                  </div>

                  {s.description && (
                    <p className="mt-2 text-xs text-slate-300 line-clamp-3">
                      {s.description}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
                    <div className="flex flex-wrap gap-2">
                      {s.citizenship_required && (
                        <span className="rounded-full border border-slate-700 px-2 py-0.5">
                          Citizenship: {s.citizenship_required}
                        </span>
                      )}
                      {s.eligible_regions && s.eligible_regions.length > 0 && (
                        <span className="rounded-full border border-slate-700 px-2 py-0.5">
                          Regions: {s.eligible_regions.join(", ")}
                        </span>
                      )}
                      {s.eligible_majors && s.eligible_majors.length > 0 && (
                        <span className="rounded-full border border-slate-700 px-2 py-0.5">
                          Majors: {s.eligible_majors.join(", ")}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <FavoriteHeartButton scholarship={s} />

                      <button
                        type="button"
                        onClick={() => {
                          if (!inProgress) {
                            startTracking({
                              id: s.id,
                              name: s.name,
                              provider: s.provider,
                              description: s.description,
                              award_amount: s.award_amount,
                              currency: s.currency,
                              deadline_at: s.deadline_at,
                              application_url: s.application_url,
                            });
                            router.push(
                              `/road-to-success?scholarshipId=${encodeURIComponent(
                                s.id,
                              )}`,
                            );
                          } else {
                            selectTracked(s.id);
                            router.push(
                              `/road-to-success?scholarshipId=${encodeURIComponent(
                                s.id,
                              )}`,
                            );
                          }
                        }}
                        className={`inline-flex items-center justify-center rounded-md px-3 py-1.5 text-xs font-semibold shadow-sm transition ${
                          inProgress
                            ? "border border-emerald-500/70 bg-emerald-900/40 text-emerald-200 hover:border-emerald-400"
                            : "border border-sky-500/60 bg-slate-900 text-sky-200 hover:border-sky-400 hover:text-sky-100"
                        }`}
                      >
                        {inProgress ? "In Progress" : "Plan your Submission"}
                      </button>

                      {s.application_url && (
                        <a
                          href={s.application_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500"
                        >
                          Apply Now
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}

export default function ScholarshipsPage() {
  return (
    <ProtectedRoute>
      <ScholarshipsContent />
    </ProtectedRoute>
  );
}