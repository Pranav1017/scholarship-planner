"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useFavorites } from "@/context/favorites-context";
import { FavoriteHeartButton } from "@/components/FavoriteHeartButton";
import { useRoadmap } from "@/context/roadmap-context";
import { useAuth } from "@/context/auth-context";
import { listMyRoadmapTasks } from "@/lib/roadmap-client";

function FavoritesContent() {
  const router = useRouter();
  const { favorites } = useFavorites();
  const { isTracked, startTracking, selectTracked } = useRoadmap();
  const { accessToken } = useAuth();

  // Track which scholarships actually have a saved Road to Success plan
  // in the backend. "In Progress" will only show when a plan exists.
  const [plannedScholarshipIds, setPlannedScholarshipIds] = useState<
    Set<string>
  >(new Set());

  useEffect(() => {
    if (!accessToken) return;

    (async () => {
      try {
        const tasks = await listMyRoadmapTasks(accessToken);
        const ids = new Set<string>();
        for (const t of tasks) {
          ids.add(t.scholarship_id);
        }
        setPlannedScholarshipIds(ids);
      } catch {
        // If roadmap tasks cannot be loaded, fall back to showing only
        // "Plan your Submission" (no In Progress labels).
        setPlannedScholarshipIds(new Set());
      }
    })();
  }, [accessToken]);

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 pt-6 pb-12">
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900/80 p-6 shadow-lg shadow-slate-950/40">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="mb-1 text-2xl font-semibold text-slate-50">
              My Favorites
            </h1>
            <p className="text-sm text-slate-400">
              These are the scholarships you've favorited. Use this list to keep
              track of opportunities you care about most.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="inline-flex items-center justify-center rounded-md border border-slate-600 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-100 shadow-sm transition hover:border-sky-500 hover:text-sky-200"
          >
            ← Back to Dashboard
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/80 p-6">
        {favorites.length === 0 ? (
          <p className="text-sm text-slate-300">
            You haven't added any scholarships to your favorites yet. Look
            for the heart icon next to scholarships and click it to add them
            here.
          </p>
        ) : (
          <div className="space-y-4">
            {favorites.map((s) => (
              <div
                key={s.id}
                className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-900/80 p-4 shadow-sm shadow-slate-950/30"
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
                      {s.deadline_at
                        ? new Date(s.deadline_at).toLocaleDateString(
                            undefined,
                            {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                            },
                          )
                        : "Deadline not specified"}
                    </div>
                  </div>
                </div>

                {s.description && (
                  <p className="text-xs text-slate-300 line-clamp-3">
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
                        const hasPlan = plannedScholarshipIds.has(s.id);
                        // Always ensure the scholarship is tracked in the local roadmap context.
                        if (!isTracked(s.id)) {
                          startTracking(s);
                        } else {
                          selectTracked(s.id);
                        }
                        router.push(
                          `/road-to-success?scholarshipId=${encodeURIComponent(
                            s.id,
                          )}`,
                        );
                      }}
                      className={`inline-flex items-center justify-center rounded-md px-3 py-1.5 text-xs font-semibold shadow-sm transition ${
                        plannedScholarshipIds.has(s.id)
                          ? "border border-emerald-500/70 bg-emerald-900/40 text-emerald-200 hover:border-emerald-400"
                          : "border border-sky-500/60 bg-slate-900 text-sky-200 hover:border-sky-400 hover:text-sky-100"
                      }`}
                    >
                      {plannedScholarshipIds.has(s.id)
                        ? "In Progress"
                        : "Plan your Submission"}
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
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default function FavoritesPage() {
  return (
    <ProtectedRoute>
      <FavoritesContent />
    </ProtectedRoute>
  );
}