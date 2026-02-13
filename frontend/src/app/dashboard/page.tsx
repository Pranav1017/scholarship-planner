"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useAuth } from "@/context/auth-context";
import {
  fetchAllScholarships,
  type Scholarship,
} from "@/lib/scholarships-client";
import { FavoriteHeartButton } from "@/components/FavoriteHeartButton";
import { useRoadmap } from "@/context/roadmap-context";

function DashboardContent() {
  const { user, accessToken } = useAuth();
  const router = useRouter();
  const { isTracked, startTracking, selectTracked } = useRoadmap();

  const firstName =
    user?.first_name?.trim() ||
    (user?.email ? user.email.split("@")[0] : "");

  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const pageSize = 10;

  const totalPages =
    scholarships.length > 0
      ? Math.ceil(scholarships.length / pageSize)
      : 1;
  const currentPage = Math.min(page, totalPages - 1);
  const startIndex = currentPage * pageSize;
  const visibleScholarships = scholarships.slice(
    startIndex,
    startIndex + pageSize,
  );

  useEffect(() => {
    if (!accessToken) {
      setLoading(false);
      setScholarships([]);
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await fetchAllScholarships(accessToken);
        if (!cancelled) {
          setScholarships(data);
          setPage(0);
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            (err as { message?: string })?.message ??
            "Failed to load scholarships.";
          setError(msg);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 pt-6 pb-12">
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900/80 p-6 shadow-lg shadow-slate-950/40">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="mb-1 text-2xl font-semibold text-slate-50">
              Dashboard
            </h1>
            <p className="text-sm text-slate-400">
              Welcome{firstName ? `, ${firstName}` : ""}. Browse top scholarships
              below and apply directly from this page.
            </p>
            <p className="mt-1 text-sm text-slate-400">
              For best matching, start by{" "}
              <Link
                href="/profile"
                className="font-semibold text-sky-400 hover:text-sky-300"
              >
                updating your eligibility profile
              </Link>
              .
            </p>
          </div>
        </div>
      </section>


      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-300">
          Available Scholarships
        </h2>

        {loading && (
          <p className="text-sm text-slate-400">Loading scholarships…</p>
        )}

        {error && (
          <p className="text-sm text-red-300">
            Unable to load scholarships: {error}
          </p>
        )}

        {!loading && !error && scholarships.length === 0 && (
          <p className="text-sm text-slate-400">
            No scholarships are currently available.
          </p>
        )}

        {!loading && !error && scholarships.length > 0 && (
          <>
            <div className="space-y-4">
              {visibleScholarships.map((scholarship) => {
                const inProgress = isTracked(scholarship.id);

                return (
                  <div
                    key={scholarship.id}
                    className="rounded-lg border border-slate-800 bg-slate-900/80 p-4 shadow-sm shadow-slate-950/30"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-50">
                          {scholarship.name}
                        </h3>
                        {scholarship.provider && (
                          <p className="text-xs text-slate-400">
                            {scholarship.provider}
                          </p>
                        )}
                      </div>
                      <div className="text-right text-xs text-slate-300">
                        <div>
                          {scholarship.award_amount != null
                            ? `${scholarship.currency} ${scholarship.award_amount.toLocaleString()}`
                            : "Award varies"}
                        </div>
                        <div className="text-slate-400">
                          {scholarship.deadline_at
                            ? new Date(
                                scholarship.deadline_at,
                              ).toLocaleDateString(undefined, {
                                year: "numeric",
                                month: "short",
                                day: "numeric",
                              })
                            : "Deadline not specified"}
                        </div>
                      </div>
                    </div>

                    {scholarship.description && (
                      <p className="mt-2 text-xs text-slate-300 line-clamp-3">
                        {scholarship.description}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
                      <div className="flex flex-wrap gap-2">
                        {scholarship.citizenship_required && (
                          <span className="rounded-full border border-slate-700 px-2 py-0.5">
                            Citizenship: {scholarship.citizenship_required}
                          </span>
                        )}
                        {scholarship.eligible_regions &&
                          scholarship.eligible_regions.length > 0 && (
                            <span className="rounded-full border border-slate-700 px-2 py-0.5">
                              Regions: {scholarship.eligible_regions.join(", ")}
                            </span>
                          )}
                        {scholarship.eligible_majors &&
                          scholarship.eligible_majors.length > 0 && (
                            <span className="rounded-full border border-slate-700 px-2 py-0.5">
                              Majors: {scholarship.eligible_majors.join(", ")}
                            </span>
                          )}
                      </div>

                      <div className="flex items-center gap-2">
                        <FavoriteHeartButton scholarship={scholarship} />

                        <button
                          type="button"
                          onClick={() => {
                            if (!inProgress) {
                              startTracking({
                                id: scholarship.id,
                                name: scholarship.name,
                                provider: scholarship.provider,
                                description: scholarship.description,
                                award_amount: scholarship.award_amount,
                                currency: scholarship.currency,
                                deadline_at: scholarship.deadline_at,
                                application_url: scholarship.application_url,
                              });
                              router.push(
                                `/road-to-success?scholarshipId=${encodeURIComponent(
                                  scholarship.id,
                                )}`,
                              );
                            } else {
                              selectTracked(scholarship.id);
                              router.push(
                                `/road-to-success?scholarshipId=${encodeURIComponent(
                                  scholarship.id,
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

                        {scholarship.application_url && (
                          <a
                            href={scholarship.application_url}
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
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-end gap-2 text-xs text-slate-300">
                <span className="mr-2">
                  Page {currentPage + 1} of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPage((prev) => (prev > 0 ? prev - 1 : prev))
                  }
                  disabled={currentPage === 0}
                  className="inline-flex items-center justify-center rounded-md border border-slate-600 bg-slate-900 px-3 py-1 font-medium text-slate-100 shadow-sm transition hover:border-sky-500 hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPage((prev) =>
                      prev + 1 < totalPages ? prev + 1 : prev,
                    )
                  }
                  disabled={currentPage >= totalPages - 1}
                  className="inline-flex items-center justify-center rounded-md border border-slate-600 bg-slate-900 px-3 py-1 font-medium text-slate-100 shadow-sm transition hover:border-sky-500 hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute>
      <DashboardContent />
    </ProtectedRoute>
  );
}