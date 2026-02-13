"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useRoadmap } from "@/context/roadmap-context";
import { useAuth } from "@/context/auth-context";
import {
  upsertRoadmapTasksForScholarship,
  listMyRoadmapTasks,
  type RoadmapTask,
  listStepTrackerEntriesForScholarship,
  upsertStepTrackerEntriesForScholarship,
  type StepTrackerEntry,
  sendStepProgressNotifications,
} from "@/lib/roadmap-client";

type ActivityId =
  | "fill_basic_information"
  | "attach_resume"
  | "attach_transcripts"
  | "attach_recommendation_letters"
  | "draft_essay"
  | "review_essay"
  | "finalise_essay"
  | "attach_essay"
  | "review_entire_application"
  | "submit";

type ActivityDefinition = {
  id: ActivityId;
  label: string;
};

const ACTIVITIES: ActivityDefinition[] = [
  { id: "fill_basic_information", label: "Fill basic information" },
  { id: "attach_resume", label: "Attach resume" },
  { id: "attach_transcripts", label: "Attach transcripts" },
  {
    id: "attach_recommendation_letters",
    label: "Attach recommendation letters",
  },
  { id: "draft_essay", label: "Draft essay" },
  { id: "review_essay", label: "Review essay" },
  { id: "finalise_essay", label: "Finalise essay" },
  { id: "attach_essay", label: "Attach essay" },
  { id: "review_entire_application", label: "Review entire application" },
  { id: "submit", label: "Submit" },
];

type ActivityProgress = {
  title: string;
  note: string;
  date: string | null; // YYYY-MM-DD
};

type ScholarshipProgressMap = Record<string, ActivityProgress>;

type PlannerStep = {
  id: string;
  label: string;
};

type ScholarshipStepsMap = Record<string, PlannerStep[]>;

type CalendarShape = {
  year: number;
  month: number; // 0-based
  weeks: (number | null)[][];
};

function buildCalendar(baseDate: Date): CalendarShape {
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const firstWeekday = firstOfMonth.getDay(); // 0 (Sun) - 6 (Sat)
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const weeks: (number | null)[][] = [];
  let currentDay = 1 - firstWeekday;

  while (currentDay <= daysInMonth) {
    const week: (number | null)[] = [];
    for (let i = 0; i < 7; i += 1) {
      if (currentDay < 1 || currentDay > daysInMonth) {
        week.push(null);
      } else {
        week.push(currentDay);
      }
      currentDay += 1;
    }
    weeks.push(week);
  }

  return { year, month, weeks };
}

function RoadToSuccessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { tracked, selectedId, selectTracked, clearSelected, getTrackedById } =
    useRoadmap();
  const { accessToken, user } = useAuth();

  const selectedScholarship = useMemo(
    () => (selectedId ? getTrackedById(selectedId) : undefined),
    [selectedId, getTrackedById],
  );

  const [progressByScholarship, setProgressByScholarship] = useState<
    Record<string, ScholarshipProgressMap>
  >({});
  const [stepsByScholarship, setStepsByScholarship] =
    useState<ScholarshipStepsMap>({});
  const [allRoadmapTasks, setAllRoadmapTasks] = useState<RoadmapTask[]>([]);
  const [googleCalendarEmailInput, setGoogleCalendarEmailInput] =
    useState("");
  const [emailsByScholarship, setEmailsByScholarship] = useState<
    Record<string, string[]>
  >({});
  const [plannerVisible, setPlannerVisible] = useState(false);
  const [plannerError, setPlannerError] = useState<string | null>(null);
  const [plannerSuccess, setPlannerSuccess] = useState<string | null>(null);

  const [trackerVisible, setTrackerVisible] = useState(false);
  const [trackerEntries, setTrackerEntries] = useState<StepTrackerEntry[]>([]);
  const [trackerLoading, setTrackerLoading] = useState(false);
  const [trackerError, setTrackerError] = useState<string | null>(null);
  const [trackerSuccess, setTrackerSuccess] = useState<string | null>(null);
  const [busyDayDialogOpen, setBusyDayDialogOpen] = useState(false);
  const [submitDateErrorOpen, setSubmitDateErrorOpen] = useState(false);
  const [attachEssayDateErrorOpen, setAttachEssayDateErrorOpen] =
    useState(false);
  const [finaliseEssayDateErrorOpen, setFinaliseEssayDateErrorOpen] =
    useState(false);
  const [reviewApplicationDateErrorOpen, setReviewApplicationDateErrorOpen] =
    useState(false);
  const [calendarBaseDateOverride, setCalendarBaseDateOverride] =
    useState<Date | null>(null);

  const activeScholarshipId = selectedScholarship?.id ?? null;


  const calendarBaseDate = useMemo(() => {
    if (calendarBaseDateOverride) {
      return calendarBaseDateOverride;
    }

    return selectedScholarship?.deadline_at
      ? new Date(selectedScholarship.deadline_at)
      : new Date();
  }, [selectedScholarship, calendarBaseDateOverride]);

  const calendar = useMemo(
    () => buildCalendar(calendarBaseDate),
    [calendarBaseDate],
  );

  // Ensure each tracked scholarship has an initial set of planner steps.
  useEffect(() => {
    if (!activeScholarshipId) return;
    setStepsByScholarship((prev) => {
      if (prev[activeScholarshipId]?.length) {
        return prev;
      }
      return {
        ...prev,
        [activeScholarshipId]: ACTIVITIES.map((a) => ({
          id: a.id,
          label: a.label,
        })),
      };
    });
  }, [activeScholarshipId]);

  const currentSteps: PlannerStep[] = useMemo(() => {
    if (!activeScholarshipId) return [];
    return stepsByScholarship[activeScholarshipId] ?? [];
  }, [activeScholarshipId, stepsByScholarship]);

  const googleCalendarEmails = useMemo(() => {
    const base =
      activeScholarshipId && emailsByScholarship[activeScholarshipId]
        ? emailsByScholarship[activeScholarshipId]
        : [];
    const set = new Set<string>(base);
    if (user?.email) {
      set.add(user.email.trim());
    }
    return Array.from(set);
  }, [activeScholarshipId, emailsByScholarship, user]);

  // Today in YYYY-MM-DD form; used to prevent selecting past dates.
  const todayStr = useMemo(
    () => new Date().toISOString().slice(0, 10),
    [],
  );

  // Date helpers for step tracker highlighting.
  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const startOfWeek = useMemo(() => {
    const d = new Date(todayStart);
    // Start week on Sunday.
    d.setDate(d.getDate() - d.getDay());
    d.setHours(0, 0, 0, 0);
    return d;
  }, [todayStart]);

  const endOfWeek = useMemo(() => {
    const d = new Date(startOfWeek);
    d.setDate(d.getDate() + 6);
    d.setHours(23, 59, 59, 999);
    return d;
  }, [startOfWeek]);

  const isPlanComplete = useMemo(() => {
    if (!selectedScholarship || !activeScholarshipId) return false;
    const perScholar =
      progressByScholarship[selectedScholarship.id] ??
      ({} as ScholarshipProgressMap);
    if (currentSteps.length === 0) return false;

    for (const step of currentSteps) {
      const p = perScholar[step.id];
      if (!p || !p.title || p.title.trim() === "" || !p.date) {
        return false;
      }
    }
    return true;
  }, [selectedScholarship, activeScholarshipId, progressByScholarship, currentSteps]);

  // Load all roadmap tasks for the current user once (for calendar + per-scholarship hydrate).
  useEffect(() => {
    if (!accessToken) return;
 
    (async () => {
      try {
        const tasks = await listMyRoadmapTasks(accessToken);
        setAllRoadmapTasks(tasks);
      } catch {
        // Fail silent; planner can still operate on local state.
      }
    })();
  }, [accessToken]);
 
  // Hydrate steps/progress for the active scholarship from all roadmap tasks.
  useEffect(() => {
    if (!activeScholarshipId) return;
    const forScholar = allRoadmapTasks.filter(
      (t) => t.scholarship_id === activeScholarshipId,
    );
    if (forScholar.length === 0) {
      return;
    }
 
    setStepsByScholarship((prev) => ({
      ...prev,
      [activeScholarshipId]: forScholar.map((t) => ({
        id: t.step_id,
        label: t.step_label,
      })),
    }));
 
    setProgressByScholarship((prev) => {
      const prevAll = { ...prev };
      const perScholar: ScholarshipProgressMap = {};
      for (const t of forScholar) {
        perScholar[t.step_id] = {
          title: t.step_label,
          note: t.note ?? "",
          date: t.date,
        };
      }
      prevAll[activeScholarshipId] = perScholar;
      return prevAll;
    });

    // Hydrate notification emails for this scholarship from persisted tasks.
    setEmailsByScholarship((prev) => {
      const prevAll = { ...prev };
      const emailSet = new Set<string>();
      for (const t of forScholar) {
        if (!t.notification_emails) continue;
        for (const email of t.notification_emails) {
          if (email && email.trim()) {
            emailSet.add(email.trim());
          }
        }
      }
      if (emailSet.size > 0) {
        prevAll[activeScholarshipId] = Array.from(emailSet);
      }
      return prevAll;
    });
  }, [activeScholarshipId, allRoadmapTasks]);

  // Keep "Track my Progress" table in sync with the current plan for the
  // active scholarship: step name edits, added/removed steps, and planner
  // due date changes are reflected immediately while preserving per-step
  // in_progress/completed status from the tracker.
  useEffect(() => {
    if (!trackerVisible || !selectedScholarship || !activeScholarshipId) {
      return;
    }

    setTrackerEntries((prev) => {
      const existingByStep = new Map<string, StepTrackerEntry>();
      for (const entry of prev) {
        existingByStep.set(entry.step_id, entry);
      }

      const perScholar: ScholarshipProgressMap =
        progressByScholarship[selectedScholarship.id] ??
        ({} as ScholarshipProgressMap);
      const scholarshipShortName =
        selectedScholarship.name.length > 20
          ? `${selectedScholarship.name.slice(0, 20)}…`
          : selectedScholarship.name;

      const rebuilt: StepTrackerEntry[] = currentSteps.map((step, idx) => {
        const existing = existingByStep.get(step.id);
        const p = perScholar[step.id];

        return {
          id:
            existing?.id ??
            `${selectedScholarship.id}-${step.id}-${idx}`,
          user_id: existing?.user_id ?? "",
          scholarship_id: selectedScholarship.id,
          scholarship_short_name:
            existing?.scholarship_short_name ?? scholarshipShortName,
          step_id: step.id,
          step_label: p?.title || step.label,
          in_progress: existing?.in_progress ?? false,
          completed: existing?.completed ?? false,
          // If the planner has a date for this step, use it as the source
          // of truth so plan due date changes immediately reflect in the
          // tracker table. Otherwise, preserve any existing tracker-specific
          // due date.
          due_date: p?.date ?? existing?.due_date ?? null,
          created_at: existing?.created_at ?? "",
          updated_at: existing?.updated_at ?? "",
        };
      });

      return rebuilt;
    });
  }, [
    trackerVisible,
    selectedScholarship,
    activeScholarshipId,
    currentSteps,
    progressByScholarship,
  ]);

  const { markedDates, tooltipsByDate, colorByDate } = useMemo(() => {
    const marked = new Set<string>();
    const tooltips = new Map<string, string>();
    const colors = new Map<string, string[]>();
 
    const colorPalette = [
      "bg-emerald-900/70 text-emerald-100 border-emerald-500/80",
      "bg-sky-900/70 text-sky-100 border-sky-500/80",
      "bg-violet-900/70 text-violet-100 border-violet-500/80",
      "bg-amber-900/70 text-amber-100 border-amber-500/80",
      "bg-rose-900/70 text-rose-100 border-rose-500/80",
    ];
 
    const colorByScholarship = new Map<string, string>();
    let paletteIndex = 0;
 
    const getColorForScholarship = (scholarshipId: string) => {
      const existing = colorByScholarship.get(scholarshipId);
      if (existing) return existing;
      const color =
        colorPalette[paletteIndex % colorPalette.length];
      paletteIndex += 1;
      colorByScholarship.set(scholarshipId, color);
      return color;
    };
 
    // 1) Persisted roadmap tasks for all scholarships EXCEPT the active one.
    //    The active scholarship's tasks come from local planner state so the
    //    calendar can update immediately as the user edits dates.
    for (const task of allRoadmapTasks) {
      const rawDate = task.date as string;
      if (!rawDate) continue;
      if (activeScholarshipId && task.scholarship_id === activeScholarshipId) {
        // Skip persisted tasks for the active scholarship to avoid stale data.
        continue;
      }
      const dateKey = rawDate.slice(0, 10);
      marked.add(dateKey);
 
      const line = `${task.scholarship_short_name} – ${task.step_label}`;
      const existingTooltip = tooltips.get(dateKey);
      tooltips.set(dateKey, existingTooltip ? `${existingTooltip}\n${line}` : line);
 
      const color = getColorForScholarship(task.scholarship_id);
      const existingColors = colors.get(dateKey) ?? [];
      if (!existingColors.includes(color)) {
        colors.set(dateKey, [...existingColors, color]);
      }
    }
 
    // 2) Live planner tasks for the active scholarship based on local state,
    //    so the calendar reflects changes immediately (without waiting for Save).
    if (activeScholarshipId && selectedScholarship) {
      const perScholar =
        progressByScholarship[activeScholarshipId] ??
        ({} as ScholarshipProgressMap);
      const scholarshipShortName =
        selectedScholarship.name.length > 20
          ? `${selectedScholarship.name.slice(0, 20)}…`
          : selectedScholarship.name;
 
      for (const step of currentSteps) {
        const p = perScholar[step.id];
        if (!p?.date) continue;
        const dateKey = p.date.slice(0, 10);
        marked.add(dateKey);
 
        const label = p.title || step.label;
        const line = `${scholarshipShortName} – ${label}`;
        const existingTooltip = tooltips.get(dateKey);
        tooltips.set(
          dateKey,
          existingTooltip ? `${existingTooltip}\n${line}` : line,
        );
 
        const color = getColorForScholarship(activeScholarshipId);
        const existingColors = colors.get(dateKey) ?? [];
        if (!existingColors.includes(color)) {
          colors.set(dateKey, [...existingColors, color]);
        }
      }
    }
 
    return { markedDates: marked, tooltipsByDate: tooltips, colorByDate: colors };
  }, [
    allRoadmapTasks,
    activeScholarshipId,
    currentSteps,
    progressByScholarship,
    selectedScholarship,
  ]);

  // Sync query param scholarshipId with selected tracked scholarship on first load.
  // If there is NO scholarshipId in the URL (e.g., user clicked top "Road to Success"
  // tab), clear any previous selection so the dropdown points to the placeholder
  // "Select a scholarship to view progress".
  useEffect(() => {
    const fromQuery = searchParams.get("scholarshipId");
    if (!fromQuery) {
      clearSelected();
      return;
    }
    const existing = getTrackedById(fromQuery);
    if (existing) {
      selectTracked(fromQuery);
    }
  }, [searchParams, getTrackedById, selectTracked, clearSelected]);

  return (
    <main className="flex min-h-screen w-full flex-col bg-slate-950 text-slate-50">
      <section className="w-full border-b border-slate-800 bg-slate-900/90 px-6 py-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="mb-1 text-2xl font-semibold text-slate-50">
              Road to Success
            </h1>
            <p className="text-sm text-slate-400">
              Track your progress for specific scholarships you care about most.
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

      <section className="flex-1 w-full bg-slate-900/90 px-6 pb-8 pt-4 overflow-y-auto">
        {tracked.length === 0 ? (
          <div className="space-y-3 text-sm text-slate-300">
            <p>
              You haven’t started tracking any scholarships yet. Use the{" "}
              <span className="font-semibold text-sky-300">
                Plan your Submission
              </span>{" "}
              button on scholarships in your Dashboard, Matched Scholarships, or
              Eligibility Profile pages to add them here.
            </p>
          </div>
        ) : (
          <>
            <div className="mb-4 space-y-2">
              <label
                htmlFor="tracked_scholarship"
                className="block text-xs font-medium uppercase tracking-wide text-slate-300"
              >
                Tracked scholarships
              </label>
              <select
                id="tracked_scholarship"
                value={selectedId ?? ""}
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) return;
                  selectTracked(id);
                  router.replace(
                    `/road-to-success?scholarshipId=${encodeURIComponent(id)}`,
                  );
                  setPlannerVisible(false);
                  setPlannerError(null);
                  setPlannerSuccess(null);
                }}
                className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
              >
                <option value="">Select a scholarship to view progress</option>
                {tracked.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.provider ? ` — ${s.provider}` : ""}
                  </option>
                ))}
              </select>
            </div>

            {selectedScholarship ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-4">
                  <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-slate-50">
                        {selectedScholarship.name}
                      </h2>
                      {selectedScholarship.provider && (
                        <p className="text-xs text-slate-400">
                          {selectedScholarship.provider}
                        </p>
                      )}
                    </div>
                    <div className="text-right text-xs text-slate-300">
                      <div>
                        {selectedScholarship.award_amount != null ? (
                          <>
                            {selectedScholarship.currency ?? "USD"}{" "}
                            {selectedScholarship.award_amount.toLocaleString()}
                          </>
                        ) : (
                          "Award varies"
                        )}
                      </div>
                      <div className="text-slate-400">
                        {selectedScholarship.deadline_at
                          ? new Date(
                              selectedScholarship.deadline_at,
                            ).toLocaleDateString(undefined, {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                            })
                          : "Deadline not specified"}
                      </div>
                    </div>
                  </div>

                  {selectedScholarship.description && (
                    <p className="text-xs text-slate-300">
                      {selectedScholarship.description}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    {selectedScholarship.application_url && (
                      <a
                        href={selectedScholarship.application_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500"
                      >
                        Open application
                      </a>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      {activeScholarshipId &&
                      allRoadmapTasks.some(
                        (t) => t.scholarship_id === activeScholarshipId,
                      ) ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setPlannerVisible(true);
                              setPlannerError(null);
                              setPlannerSuccess(null);
                              // Hide Track my Progress while editing the plan.
                              setTrackerVisible(false);
                              setTrackerError(null);
                              setTrackerSuccess(null);
                            }}
                            className="inline-flex items-center justify-center rounded-md border border-emerald-500/70 bg-emerald-900/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 shadow-sm transition hover:border-emerald-400"
                          >
                            Update Plan
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!selectedScholarship || !accessToken) {
                                setTrackerError(
                                  "You must be signed in and have a selected scholarship to track progress.",
                                );
                                return;
                              }

                              setPlannerVisible(false);
                              setPlannerError(null);
                              setPlannerSuccess(null);
                              setTrackerVisible(true);
                              setTrackerError(null);
                              setTrackerSuccess(null);
                              setTrackerLoading(true);

                              try {
                                const existing =
                                  await listStepTrackerEntriesForScholarship(
                                    accessToken,
                                    selectedScholarship.id,
                                  );

                                if (existing.length > 0) {
                                  setTrackerEntries(existing);
                                } else {
                                  // Bootstrap tracker entries from current planner steps.
                                  const perScholar: ScholarshipProgressMap =
                                    progressByScholarship[selectedScholarship.id] ??
                                    ({} as ScholarshipProgressMap);
                                  const scholarshipShortName =
                                    selectedScholarship.name.length > 20
                                      ? `${selectedScholarship.name.slice(0, 20)}…`
                                      : selectedScholarship.name;

                                  const bootstrapped: StepTrackerEntry[] =
                                    currentSteps.map((step, idx) => {
                                      const p = perScholar[step.id];
                                      return {
                                        id: `${selectedScholarship.id}-${step.id}-${idx}`,
                                        user_id: "",
                                        scholarship_id: selectedScholarship.id,
                                        scholarship_short_name: scholarshipShortName,
                                        step_id: step.id,
                                        step_label: p?.title || step.label,
                                        in_progress: false,
                                        completed: false,
                                        due_date: p?.date ?? null,
                                        created_at: "",
                                        updated_at: "",
                                      };
                                    });
                                  setTrackerEntries(bootstrapped);
                                }
                              } catch (err) {
                                const message =
                                  (err as any)?.message ??
                                  "Failed to load step progress for this scholarship.";
                                setTrackerError(message);
                              } finally {
                                setTrackerLoading(false);
                              }
                            }}
                            className="inline-flex items-center justify-center rounded-md border border-slate-600 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-100 shadow-sm transition hover:border-sky-500 hover:text-sky-200"
                          >
                            Track my Progress
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPlannerVisible(true);
                            setPlannerError(null);
                            setPlannerSuccess(null);
                            // Hide Track my Progress while creating/editing the plan.
                            setTrackerVisible(false);
                            setTrackerError(null);
                            setTrackerSuccess(null);
                          }}
                          className="inline-flex items-center justify-center rounded-md border border-emerald-500/70 bg-emerald-900/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 shadow-sm transition hover:border-emerald-400"
                        >
                          Plan
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {plannerVisible && (
                  <div className="mt-2 grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)]">
                    <div className="space-y-4">
                      <div className="rounded-lg border border-sky-400 bg-sky-50 p-4 text-xs text-sky-900">
                        <h3 className="mb-2 text-sm font-semibold text-sky-950">
                          Application preparation steps
                        </h3>
                        <p className="text-sky-800">
                          All steps are required. You can rename each step and
                          must provide a completion date; those dates will be
                          highlighted on the calendar.
                        </p>

                        <div className="mt-3 space-y-3">
                          {currentSteps.map((step, index) => {
                            const perScholar: ScholarshipProgressMap =
                              (activeScholarshipId &&
                                progressByScholarship[activeScholarshipId]) ||
                              ({} as ScholarshipProgressMap);
                            const progress: ActivityProgress =
                              perScholar[step.id] ?? {
                                title: step.label,
                                note: "",
                                date: null,
                              };

                            const missingDate =
                              plannerVisible &&
                              (!progress.date || progress.date === "");
                            const missingTitle =
                              plannerVisible &&
                              (!progress.title ||
                                progress.title.trim() === "");

                            return (
                              <div
                                key={step.id}
                                className="flex flex-col gap-1 rounded-md border border-sky-300 bg-sky-100 p-3"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                                    <span className="text-[11px] font-semibold text-sky-950">
                                      Step name (required)
                                    </span>
                                    <input
                                      type="text"
                                      value={progress.title}
                                      onChange={(e) => {
                                        if (!selectedScholarship) return;
                                        const value = e.target.value;
                                        setProgressByScholarship((prev) => {
                                          const prevForScholar =
                                            prev[selectedScholarship.id] ?? {};
                                          const existing =
                                            prevForScholar[step.id] ?? {
                                              title: step.label,
                                              note: "",
                                              date: null,
                                            };
                                          return {
                                            ...prev,
                                            [selectedScholarship.id]: {
                                              ...prevForScholar,
                                              [step.id]: {
                                                title: value,
                                                note: existing.note,
                                                date: existing.date,
                                              },
                                            },
                                          };
                                        });
                                      }}
                                      className={`min-w-0 flex-1 rounded-md border px-2 py-1 text-[11px] text-sky-950 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500 ${
                                        missingTitle
                                          ? "border-red-500 bg-red-950/40"
                                          : "border-sky-300 bg-sky-50"
                                      }`}
                                      placeholder={step.label}
                                      required
                                    />
                                  </div>
                                  <div className="flex flex-col items-start gap-1">
                                    <span className="text-[11px] font-semibold text-sky-950">
                                      Due date
                                    </span>
                                    <div className="relative flex items-center">
                                    <input
                                      type="date"
                                      value={progress.date ?? ""}
                                      min={todayStr}
                                      onChange={(e) => {
                                        if (!selectedScholarship || !activeScholarshipId) {
                                          return;
                                        }

                                        const newValue = e.target.value || null;
                                        const oldValue = progress.date;

                                        // If nothing actually changed, do nothing.
                                        if (newValue === oldValue) {
                                          return;
                                        }

                                        // Allow clearing the date with no validation.
                                        if (!newValue) {
                                          setProgressByScholarship((prev) => {
                                            const prevForScholar =
                                              prev[selectedScholarship.id] ?? {};
                                            const existing =
                                              prevForScholar[step.id] ?? {
                                                title: step.label,
                                                note: "",
                                                date: null,
                                              };
                                            return {
                                              ...prev,
                                              [selectedScholarship.id]: {
                                                ...prevForScholar,
                                                [step.id]: {
                                                  ...existing,
                                                  date: null,
                                                },
                                              },
                                            };
                                          });
                                          setPlannerError(null);
                                          setPlannerSuccess(null);
                                          return;
                                        }

                                        // ---------- Busy day cap (max 3 tasks per date globally) ----------
                                        // Compute how many tasks would exist on this date after applying this change.
                                        let persistedOnDate = 0;
                                        let persistedSelfOnDate = 0;

                                        for (const t of allRoadmapTasks) {
                                          if (!t.date) continue;
                                          const dateKey = (t.date as string).slice(0, 10);
                                          if (dateKey !== newValue) continue;
                                          persistedOnDate += 1;
                                          if (
                                            t.scholarship_id === activeScholarshipId &&
                                            t.step_id === step.id
                                          ) {
                                            persistedSelfOnDate += 1;
                                          }
                                        }

                                        const perScholarForCap: ScholarshipProgressMap =
                                          progressByScholarship[activeScholarshipId] ??
                                          ({} as ScholarshipProgressMap);

                                        let plannerOthersOnDate = 0;
                                        for (const s of currentSteps) {
                                          if (s.id === step.id) continue;
                                          const pForStep = perScholarForCap[s.id];
                                          if (!pForStep?.date) continue;
                                          if (pForStep.date.slice(0, 10) === newValue) {
                                            plannerOthersOnDate += 1;
                                          }
                                        }

                                        const newTotal =
                                          (persistedOnDate - persistedSelfOnDate) +
                                          plannerOthersOnDate +
                                          1;

                                        // Enforce the Busy Day cap immediately whenever the user
                                        // commits a new due date that would push this day over 3
                                        // tasks across all scholarships. This runs only when
                                        // newValue !== oldValue, so simply opening the picker
                                        // without changing the date does not trigger the alert.
                                        if (newTotal > 3) {
                                          setBusyDayDialogOpen(true);
                                          setPlannerError(
                                            "You already have 3 tasks scheduled on this day across your roadmap—pick another day when future you is less busy.",
                                          );
                                          setPlannerSuccess(null);

                                          // Revert the input's visible value back to the previous date.
                                          if (oldValue) {
                                            e.target.value = oldValue;
                                          } else {
                                            e.target.value = "";
                                          }
                                          return;
                                        }

                                        // ---------- Ordering rules (Submit / Attach / Finalise / Review) ----------
                                        // Build an ordering snapshot that includes this new date for the current step.
                                        const currentPerScholar: ScholarshipProgressMap =
                                          progressByScholarship[activeScholarshipId] ??
                                          ({} as ScholarshipProgressMap);
                                        const existingForStep =
                                          currentPerScholar[step.id] ?? {
                                            title: step.label,
                                            note: "",
                                            date: null,
                                          };

                                        const perScholarForOrder: ScholarshipProgressMap = {
                                          ...currentPerScholar,
                                          [step.id]: {
                                            ...existingForStep,
                                            date: newValue,
                                          },
                                        };

                                        const isSubmitStep = step.id === "submit";
                                        const attachPrereqIds: ActivityId[] = [
                                          "draft_essay",
                                          "review_essay",
                                          "finalise_essay",
                                        ];
                                        const reviewPrereqIds: ActivityId[] = [
                                          "fill_basic_information",
                                          "attach_resume",
                                          "attach_transcripts",
                                          "attach_recommendation_letters",
                                          "attach_essay",
                                        ];
                                        const isAttachStep = step.id === "attach_essay";
                                        const isDraftStep = step.id === "draft_essay";
                                        const isFinaliseStep =
                                          step.id === "finalise_essay";
                                        const isReviewEntireStep =
                                          step.id === "review_entire_application";

                                        const compareDates = (
                                          a: string | null,
                                          b: string | null,
                                        ): number | null => {
                                          if (!a || !b) return null;
                                          const da = new Date(a);
                                          const db = new Date(b);
                                          if (
                                            Number.isNaN(da.getTime()) ||
                                            Number.isNaN(db.getTime())
                                          ) {
                                            return null;
                                          }
                                          const ta = da.getTime();
                                          const tb = db.getTime();
                                          if (ta < tb) return -1;
                                          if (ta > tb) return 1;
                                          return 0;
                                        };

                                        // Submit must be strictly later than all other steps.
                                        if (isSubmitStep) {
                                          for (const s of currentSteps) {
                                            if (s.id === step.id) continue;
                                            const pForStep = perScholarForOrder[s.id];
                                            if (!pForStep?.date) continue;
                                            const cmp = compareDates(
                                              pForStep.date,
                                              newValue,
                                            );
                                            if (cmp !== null && cmp >= 0) {
                                              setSubmitDateErrorOpen(true);
                                              setPlannerError(null);
                                              setPlannerSuccess(null);
                                              // Revert the input value.
                                              if (oldValue) {
                                                e.target.value = oldValue;
                                              } else {
                                                e.target.value = "";
                                              }
                                              return;
                                            }
                                          }
                                        } else if (isAttachStep) {
                                          // Attach essay must be after Draft / Review / Finalise essay, if they exist.
                                          for (const prereqId of attachPrereqIds) {
                                            const prereq = perScholarForOrder[prereqId];
                                            if (!prereq?.date) continue;
                                            const cmp = compareDates(
                                              prereq.date,
                                              newValue,
                                            );
                                            if (cmp !== null && cmp >= 0) {
                                              setAttachEssayDateErrorOpen(true);
                                              setPlannerError(null);
                                              setPlannerSuccess(null);
                                              if (oldValue) {
                                                e.target.value = oldValue;
                                              } else {
                                                e.target.value = "";
                                              }
                                              return;
                                            }
                                          }
                                          // Also enforce ordering relative to submit (if present).
                                          const submitProgress =
                                            perScholarForOrder.submit;
                                          if (submitProgress?.date) {
                                            const cmp = compareDates(
                                              newValue,
                                              submitProgress.date,
                                            );
                                            if (cmp !== null && cmp >= 0) {
                                              setSubmitDateErrorOpen(true);
                                              setPlannerError(null);
                                              setPlannerSuccess(null);
                                              if (oldValue) {
                                                e.target.value = oldValue;
                                              } else {
                                                e.target.value = "";
                                              }
                                              return;
                                            }
                                          }
                                        } else {
                                          // Non-submit, non-attach steps must be strictly earlier than submit (if set).
                                          const submitProgress =
                                            perScholarForOrder.submit;
                                          if (submitProgress?.date) {
                                            const cmp = compareDates(
                                              newValue,
                                              submitProgress.date,
                                            );
                                            if (cmp !== null && cmp >= 0) {
                                              setSubmitDateErrorOpen(true);
                                              setPlannerError(null);
                                              setPlannerSuccess(null);
                                              if (oldValue) {
                                                e.target.value = oldValue;
                                              } else {
                                                e.target.value = "";
                                              }
                                              return;
                                            }
                                          }

                                          // Finalise essay must be strictly later than Draft essay, if both exist.
                                          if (isFinaliseStep) {
                                            const draftProgress =
                                              perScholarForOrder.draft_essay;
                                            if (draftProgress?.date) {
                                              const cmp = compareDates(
                                                newValue,
                                                draftProgress.date,
                                              );
                                              if (cmp !== null && cmp <= 0) {
                                                setFinaliseEssayDateErrorOpen(true);
                                                setPlannerError(null);
                                                setPlannerSuccess(null);
                                                if (oldValue) {
                                                  e.target.value = oldValue;
                                                } else {
                                                  e.target.value = "";
                                                }
                                                return;
                                              }
                                            }
                                          }

                                          // Draft essay must be strictly earlier than Finalise essay, if Finalise exists.
                                          if (isDraftStep) {
                                            const finaliseProgress =
                                              perScholarForOrder.finalise_essay;
                                            if (finaliseProgress?.date) {
                                              const cmp = compareDates(
                                                newValue,
                                                finaliseProgress.date,
                                              );
                                              if (cmp !== null && cmp >= 0) {
                                                setFinaliseEssayDateErrorOpen(true);
                                                setPlannerError(null);
                                                setPlannerSuccess(null);
                                                if (oldValue) {
                                                  e.target.value = oldValue;
                                                } else {
                                                  e.target.value = "";
                                                }
                                                return;
                                              }
                                            }
                                          }

                                          // For any of the essay prereq steps, enforce that they remain
                                          // strictly earlier than the Attach essay date (if attach exists).
                                          if (attachPrereqIds.includes(
                                            step.id as ActivityId,
                                          )) {
                                            const attachProgress =
                                              perScholarForOrder.attach_essay;
                                            if (attachProgress?.date) {
                                              const cmp = compareDates(
                                                newValue,
                                                attachProgress.date,
                                              );
                                              if (cmp !== null && cmp >= 0) {
                                                setAttachEssayDateErrorOpen(true);
                                                setPlannerError(null);
                                                setPlannerSuccess(null);
                                                if (oldValue) {
                                                  e.target.value = oldValue;
                                                } else {
                                                  e.target.value = "";
                                                }
                                                return;
                                              }
                                            }
                                          }

                                          // Review entire application must be strictly later than
                                          // all prerequisite steps if they exist.
                                          if (isReviewEntireStep) {
                                            for (const prereqId of reviewPrereqIds) {
                                              const prereq =
                                                perScholarForOrder[prereqId];
                                              if (!prereq?.date) continue;
                                              const cmp = compareDates(
                                                newValue,
                                                prereq.date,
                                              );
                                              if (cmp !== null && cmp <= 0) {
                                                setReviewApplicationDateErrorOpen(true);
                                                setPlannerError(null);
                                                setPlannerSuccess(null);
                                                if (oldValue) {
                                                  e.target.value = oldValue;
                                                } else {
                                                  e.target.value = "";
                                                }
                                                return;
                                              }
                                            }
                                          }
                                        }

                                        // If we reach here, all validations passed – commit the new date.
                                        setProgressByScholarship((prev) => {
                                          const prevForScholar =
                                            prev[selectedScholarship.id] ?? {};
                                          const existing =
                                            prevForScholar[step.id] ?? {
                                              title: step.label,
                                              note: "",
                                              date: null,
                                            };
                                          return {
                                            ...prev,
                                            [selectedScholarship.id]: {
                                              ...prevForScholar,
                                              [step.id]: {
                                                title: existing.title,
                                                note: existing.note,
                                                date: newValue,
                                              },
                                            },
                                          };
                                        });

                                        const parsed = new Date(newValue);
                                        if (!Number.isNaN(parsed.getTime())) {
                                          setCalendarBaseDateOverride(parsed);
                                        }

                                        setPlannerError(null);
                                        setPlannerSuccess(null);
                                      }}
                                      required
                                      className={`rounded-md border px-2 py-1 pr-7 text-[11px] text-sky-950 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500 ${
                                        missingDate
                                          ? "border-red-500 bg-red-950/40"
                                          : "border-sky-300 bg-sky-50"
                                      }`}
                                    />
                                      <button
                                        type="button"
                                        onClick={(event) => {
                                          const input = event.currentTarget
                                            .previousElementSibling as HTMLInputElement | null;
                                          if (input) {
                                            // Prefer native date picker when available
                                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                                            const anyInput = input as any;
                                            if (typeof anyInput.showPicker === "function") {
                                              anyInput.showPicker();
                                            } else {
                                              input.focus();
                                            }
                                          }
                                        }}
                                        className="absolute right-2 inline-flex h-4 w-4 items-center justify-center text-black"
                                        aria-label="Open due date calendar"
                                      >
                                        <svg
                                          xmlns="http://www.w3.org/2000/svg"
                                          viewBox="0 0 20 20"
                                          fill="currentColor"
                                          className="h-3.5 w-3.5"
                                        >
                                          <path d="M6 2a1 1 0 0 1 1 1v1h6V3a1 1 0 1 1 2 0v1h1a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1h1V3a1 1 0 0 1 1-1zm0 4H4v10h12V6h-2v1a1 1 0 1 1-2 0V6H8v1a1 1 0 1 1-2 0V6z" />
                                        </svg>
                                      </button>
                                    </div>
                                  </div>
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                                  <input
                                    type="text"
                                    value={progress.note}
                                    onChange={(e) => {
                                      if (!selectedScholarship) return;
                                      const value = e.target.value;
                                      setProgressByScholarship((prev) => {
                                        const prevForScholar =
                                          prev[selectedScholarship.id] ?? {};
                                        const existing =
                                          prevForScholar[step.id] ?? {
                                            title: step.label,
                                            note: "",
                                            date: null,
                                          };
                                        return {
                                          ...prev,
                                          [selectedScholarship.id]: {
                                            ...prevForScholar,
                                            [step.id]: {
                                              title: existing.title,
                                              note: value,
                                              date: existing.date,
                                            },
                                          },
                                        };
                                      });
                                    }}
                                    className="min-w-0 flex-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] text-sky-950 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                                    placeholder="Notes for this step"
                                  />
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!activeScholarshipId) return;
                                        setStepsByScholarship((prev) => {
                                          const existingSteps =
                                            prev[activeScholarshipId] ?? [];
                                          const newStep: PlannerStep = {
                                            id: `${Date.now()}-${Math.random()
                                              .toString(36)
                                              .slice(2, 8)}`,
                                            label: "New step",
                                          };
                                          const next = [
                                            ...existingSteps.slice(0, index + 1),
                                            newStep,
                                            ...existingSteps.slice(index + 1),
                                          ];
                                          return {
                                            ...prev,
                                            [activeScholarshipId]: next,
                                          };
                                        });
                                      }}
                                      className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-slate-600 bg-slate-900 text-slate-100 hover:border-sky-500 hover:text-sky-200"
                                      aria-label="Add step below"
                                      title="Add new step"
                                    >
                                      <span className="sr-only">Add step below</span>
                                      <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        viewBox="0 0 20 20"
                                        fill="currentColor"
                                        className="h-3 w-3"
                                      >
                                        <path
                                          fillRule="evenodd"
                                          d="M10 3a1 1 0 0 1 1 1v5h5a1 1 0 1 1 0 2h-5v5a1 1 0 1 1-2 0v-5H4a1 1 0 1 1 0-2h5V4a1 1 0 0 1 1-1z"
                                          clipRule="evenodd"
                                        />
                                      </svg>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!activeScholarshipId) return;
                                        setStepsByScholarship((prev) => {
                                          const existingSteps =
                                            prev[activeScholarshipId] ?? [];
                                          if (existingSteps.length <= 1) {
                                            return prev;
                                          }
                                          const next = existingSteps.filter(
                                            (s) => s.id !== step.id,
                                          );
                                          return {
                                            ...prev,
                                            [activeScholarshipId]: next,
                                          };
                                        });
                                        setProgressByScholarship((prev) => {
                                          const prevForScholar =
                                            prev[activeScholarshipId] ?? {};
                                          // eslint-disable-next-line @typescript-eslint/no-unused-vars
                                          const { [step.id]: _removed, ...rest } =
                                            prevForScholar;
                                          return {
                                            ...prev,
                                            [activeScholarshipId]: rest,
                                          };
                                        });
                                      }}
                                      className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-red-600 bg-red-950/40 text-red-200 hover:border-red-400"
                                      aria-label="Delete step"
                                      title="Delete step"
                                    >
                                      <span className="sr-only">Delete step</span>
                                      <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        viewBox="0 0 20 20"
                                        fill="currentColor"
                                        className="h-3 w-3"
                                      >
                                        <path
                                          fillRule="evenodd"
                                          d="M7 4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1h3a1 1 0 1 1 0 2h-1v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6H4a1 1 0 1 1 0-2h3zm1 4a1 1 0 0 1 2 0v6a1 1 0 1 1-2 0V8zm4 0a1 1 0 0 1 2 0v6a1 1 0 1 1-2 0V8z"
                                          clipRule="evenodd"
                                        />
                                      </svg>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 text-xs text-slate-300 md:mt-10 md:sticky md:top-4 space-y-4">
                      <div className="rounded-lg border border-sky-400 bg-sky-50 p-4 text-xs text-sky-900">
                        <h3 className="mb-2 text-sm font-semibold text-sky-950">
                          Google Calendar connection
                        </h3>
                        <p className="text-sky-800">
                          Enter one or more email addresses for the Google
                          Calendar(s) you want to use for this application
                          plan.
                        </p>
                        <div className="mt-3 space-y-2">
                          <label
                            htmlFor="google_calendar_email"
                            className="block text-[11px] font-medium uppercase tracking-wide text-sky-950"
                          >
                            Notification email(s) (at least one)
                          </label>
                          <div className="flex flex-col gap-2">
                            <div className="flex flex-wrap gap-2">
                              <input
                                id="google_calendar_email"
                                type="email"
                                value={googleCalendarEmailInput}
                                onChange={(e) => {
                                  setGoogleCalendarEmailInput(e.target.value);
                                  setPlannerError(null);
                                  setPlannerSuccess(null);
                                }}
                                className="min-w-0 flex-1 rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-950 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                                placeholder="you@example.com"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  const raw = googleCalendarEmailInput.trim();
                                  if (!raw) {
                                    setPlannerError(
                                      "Please enter an email before adding.",
                                    );
                                    setPlannerSuccess(null);
                                    return;
                                  }
                                  const emailRegex =
                                    /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                                  if (!emailRegex.test(raw)) {
                                    setPlannerError(
                                      "Please enter a valid email address.",
                                    );
                                    setPlannerSuccess(null);
                                    return;
                                  }
                                  if (!activeScholarshipId) {
                                    setPlannerError(
                                      "Select a scholarship before adding notification emails.",
                                    );
                                    setPlannerSuccess(null);
                                    return;
                                  }

                                  // Compute new email list for this scholarship.
                                  const existingEmailsForScholar =
                                    emailsByScholarship[activeScholarshipId] ??
                                    [];
                                  if (existingEmailsForScholar.includes(raw)) {
                                    setGoogleCalendarEmailInput("");
                                    setPlannerError(null);
                                    setPlannerSuccess(null);
                                    return;
                                  }
                                  const nextEmails = [
                                    ...existingEmailsForScholar,
                                    raw,
                                  ];

                                  // Optimistically update local state so the chip appears immediately.
                                  setEmailsByScholarship((prev) => ({
                                    ...prev,
                                    [activeScholarshipId]: nextEmails,
                                  }));
                                  setGoogleCalendarEmailInput("");
                                  setPlannerError(null);
                                  setPlannerSuccess(null);

                                  // Persist notification emails immediately when there are already
                                  // roadmap tasks in the database for this scholarship. We do NOT
                                  // overwrite tasks with the in-progress planner state here; we
                                  // only update emails on top of the existing persisted tasks.
                                  if (accessToken) {
                                    const persistedForScholar = allRoadmapTasks.filter(
                                      (t) =>
                                        t.scholarship_id === activeScholarshipId,
                                    );

                                    if (persistedForScholar.length > 0) {
                                      const tasksPayload = {
                                        tasks: persistedForScholar.map((t) => ({
                                          scholarship_id: t.scholarship_id,
                                          scholarship_short_name:
                                            t.scholarship_short_name,
                                          step_id: t.step_id,
                                          step_label: t.step_label,
                                          note: t.note ?? null,
                                          // t.date is already a YYYY-MM-DD string from API
                                          date: (t.date as string).slice(0, 10),
                                        })),
                                        notification_emails: nextEmails,
                                      };

                                      try {
                                        await upsertRoadmapTasksForScholarship(
                                          accessToken,
                                          activeScholarshipId,
                                          tasksPayload,
                                        );
                                      } catch (err) {
                                        // eslint-disable-next-line no-console
                                        console.error(
                                          "Failed to save notification emails",
                                          err,
                                        );
                                        setPlannerError(
                                          "Unable to save notification emails right now. Please try again.",
                                        );
                                        setPlannerSuccess(null);
                                      }
                                    }
                                  }
                                }}
                                className="inline-flex items-center justify-center rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-100 shadow-sm transition hover:border-sky-500 hover:text-sky-200"
                              >
                                Add email
                              </button>
                            </div>

                            {googleCalendarEmails.length > 0 && (
                              <div className="flex flex-wrap gap-2">
                                {googleCalendarEmails.map((email) => (
                                  <span
                                    key={email}
                                    className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-1 text-[11px] text-sky-950"
                                  >
                                    <span>{email}</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!activeScholarshipId) return;
                                        setEmailsByScholarship((prev) => {
                                          const existing =
                                            prev[activeScholarshipId] ?? [];
                                          return {
                                            ...prev,
                                            [activeScholarshipId]:
                                              existing.filter(
                                                (e) => e !== email,
                                              ),
                                          };
                                        });
                                      }}
                                      className="rounded-full bg-sky-200 px-1 text-[10px] leading-none text-sky-900 hover:bg-sky-300"
                                      aria-label={`Remove ${email}`}
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div>
                        <h3 className="mb-2 text-sm font-semibold text-slate-50">
                          Your Scholarship Calendar
                        </h3>
                        <p className="text-slate-400">
                          Dates you choose for each activity are highlighted
                          below. This gives you a quick visual view of when you
                          plan to work on different parts of your application.
                        </p>

                        <div className="mt-3">
                          <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-200">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const y = calendarBaseDate.getFullYear();
                                  const m = calendarBaseDate.getMonth();
                                  setCalendarBaseDateOverride(new Date(y, m - 1, 1));
                                }}
                                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-100 hover:border-sky-500 hover:text-sky-200"
                              >
                                ← Prev
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  // Jump the calendar view back to the current month.
                                  setCalendarBaseDateOverride(new Date());
                                }}
                                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-100 hover:border-sky-500 hover:text-sky-200"
                              >
                                Today
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const y = calendarBaseDate.getFullYear();
                                  const m = calendarBaseDate.getMonth();
                                  setCalendarBaseDateOverride(new Date(y, m + 1, 1));
                                }}
                                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-100 hover:border-sky-500 hover:text-sky-200"
                              >
                                Next →
                              </button>
                            </div>
                            <span>
                              {calendarBaseDate.toLocaleString(undefined, {
                                month: "long",
                                year: "numeric",
                              })}
                            </span>
                          </div>
                          <div className="mt-1 overflow-hidden rounded-md border border-slate-800 bg-slate-950/40">
                            <div className="grid grid-cols-7 bg-slate-900/80 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                                (day) => (
                                  <div
                                    key={day}
                                    className="flex h-7 items-center justify-center border-b border-slate-800"
                                  >
                                    {day}
                                  </div>
                                ),
                              )}
                            </div>
                            <div className="grid grid-rows-6">
                              {calendar.weeks.map((week, wi) => (
                                <div
                                  key={wi}
                                  className="grid grid-cols-7 text-[11px]"
                                >
                                  {week.map((day, di) => {
                                    if (!day) {
                                      return (
                                        <div
                                          key={di}
                                          className="h-8 border border-slate-900/60 bg-slate-950/40"
                                        />
                                      );
                                    }

                                    const dateKey = `${calendar.year}-${String(
                                      calendar.month + 1,
                                    ).padStart(2, "0")}-${String(day).padStart(
                                      2,
                                      "0",
                                    )}`;
                                    const tooltip = tooltipsByDate.get(dateKey);
                                    const colorClasses = colorByDate.get(dateKey);

                                    return (
                                      <div
                                        key={di}
                                        title={tooltip || undefined}
                                        className="relative flex h-8 items-stretch justify-center border border-slate-900/60 overflow-hidden"
                                      >
                                        {!colorClasses || colorClasses.length === 0 ? (
                                          <div className="flex-1 bg-slate-950/40" />
                                        ) : colorClasses.length === 1 ? (
                                          <div className={`flex-1 ${colorClasses[0]}`} />
                                        ) : (
                                          colorClasses.map((cls, idx) => (
                                            <div
                                              // eslint-disable-next-line react/no-array-index-key
                                              key={`${cls}-${idx}`}
                                              className={`flex-1 ${cls} ${
                                                idx > 0 ? "border-l border-slate-900/60" : ""
                                              }`}
                                            />
                                          ))
                                        )}
                                        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-slate-50">
                                          {day}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
 
                   <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                     <div className="flex flex-wrap items-center gap-2">
                       <button
                         type="button"
                         disabled={!isPlanComplete || !accessToken}
                         onClick={async () => {
                           if (!selectedScholarship || !accessToken) return;

                           const perScholar =
                             progressByScholarship[selectedScholarship.id] ??
                             ({} as ScholarshipProgressMap);

                           // Enforce global "3 tasks per day" cap across all scholarships
                           // at save time: combine existing roadmap tasks for other
                           // scholarships with the in-memory plan for this scholarship.
                           const counts = new Map<string, number>();

                           // 1) Existing persisted tasks from other scholarships.
                           for (const t of allRoadmapTasks) {
                             if (!t.date) continue;
                             if (t.scholarship_id === selectedScholarship.id) continue;
                             const dateKey = (t.date as string).slice(0, 10);
                             counts.set(dateKey, (counts.get(dateKey) ?? 0) + 1);
                           }

                           // 2) Planned tasks for this scholarship from the current planner state.
                           for (const step of currentSteps) {
                             const p = perScholar[step.id];
                             if (!p?.date) continue;
                             const dateKey = (p.date as string).slice(0, 10);
                             counts.set(dateKey, (counts.get(dateKey) ?? 0) + 1);
                           }

                           for (const [, c] of counts) {
                             if (c > 3) {
                               setBusyDayDialogOpen(true);
                               setPlannerError(
                                 "You already have 3 tasks scheduled on this day across your roadmap—pick another day when future you is less busy.",
                               );
                               setPlannerSuccess(null);
                               return;
                             }
                           }

                           // Final safety check even though button is disabled when incomplete
                           for (const step of currentSteps) {
                             const p = perScholar[step.id];
                             if (
                               !p ||
                               !p.date ||
                               !p.title ||
                               p.title.trim() === ""
                             ) {
                               setPlannerError(
                                 "All application steps must have a name and completion date before saving.",
                               );
                               setPlannerSuccess(null);
                               return;
                             }
                           }

                           const scholarshipShortName =
                             selectedScholarship.name.length > 20
                               ? `${selectedScholarship.name.slice(0, 20)}…`
                               : selectedScholarship.name;

                           const tasksPayload = {
                             tasks: currentSteps.map((step) => {
                               const p = perScholar[step.id];
                               return {
                                 scholarship_id: selectedScholarship.id,
                                 scholarship_short_name: scholarshipShortName,
                                 step_id: step.id,
                                 step_label: p?.title || step.label,
                                 note: p?.note ?? null,
                                 date: p?.date as string,
                               };
                             }),
                             notification_emails: googleCalendarEmails,
                           };

                           try {
                             const savedTasks =
                               await upsertRoadmapTasksForScholarship(
                                 accessToken,
                                 selectedScholarship.id,
                                 tasksPayload,
                               );

                             setAllRoadmapTasks((prev) => {
                               if (!selectedScholarship) return prev;
                               const others = prev.filter(
                                 (t) =>
                                   t.scholarship_id !== selectedScholarship.id,
                               );
                               return [...others, ...savedTasks];
                             });

                             setPlannerError(null);
                             setPlannerSuccess("Plan saved.");

                             // Also sync Steptracker so Track my Progress picks up the
                             // updated plan (steps, names, and due dates) immediately.
                             try {
                               const existingTracker =
                                 await listStepTrackerEntriesForScholarship(
                                   accessToken,
                                   selectedScholarship.id,
                                 );

                               const byStepId = new Map<string, StepTrackerEntry>();
                               for (const entry of existingTracker) {
                                 byStepId.set(entry.step_id, entry);
                               }

                               const trackerPayload = {
                                 steps: currentSteps.map((step) => {
                                   const existingEntry = byStepId.get(step.id);
                                   const p = perScholar[step.id];
                                   return {
                                     scholarship_id: selectedScholarship.id,
                                     scholarship_short_name: scholarshipShortName,
                                     step_id: step.id,
                                     step_label: p?.title || step.label,
                                     in_progress:
                                       existingEntry?.in_progress ?? false,
                                     completed: existingEntry?.completed ?? false,
                                     due_date:
                                       (p?.date as string | null) ??
                                       existingEntry?.due_date ??
                                       null,
                                   };
                                 }),
                               };

                               const savedTracker =
                                 await upsertStepTrackerEntriesForScholarship(
                                   accessToken,
                                   selectedScholarship.id,
                                   trackerPayload,
                                 );

                               if (trackerVisible) {
                                 setTrackerEntries(savedTracker);
                                 setTrackerError(null);
                                 setTrackerSuccess(
                                   "Progress updated from the latest plan.",
                                 );
                               }
                             } catch (err) {
                               // eslint-disable-next-line no-console
                               console.error(
                                 "Failed to sync step tracker from updated plan",
                                 err,
                               );
                             }
                           } catch (err) {
                             // eslint-disable-next-line no-console
                             console.error("Failed to save roadmap tasks", err);
                             setPlannerError(
                               "Unable to save your plan right now. Please try again.",
                             );
                             setPlannerSuccess(null);
                           }
                         }}
                         className={`inline-flex items-center justify-center rounded-md px-3 py-1.5 text-xs font-semibold shadow-sm transition ${
                           !isPlanComplete || !accessToken
                             ? "cursor-not-allowed bg-slate-700 text-slate-300"
                             : "bg-emerald-600 text-white hover:bg-emerald-500"
                         }`}
                       >
                         Save Plan
                       </button>

                      </div>
 
                      {plannerError && (
                        <p className="text-[11px] text-red-400">
                          {plannerError}
                        </p>
                      )}
                      {plannerSuccess && !plannerError && (
                        <p className="text-[11px] text-emerald-400">
                          {plannerSuccess}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {trackerVisible && !plannerVisible && (
                  <div className="mt-4 rounded-lg border border-slate-800 bg-slate-900/80 p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-50">
                          Track my Progress
                        </h3>
                        <p className="text-xs text-slate-400">
                          Mark each step as in progress or completed and set target
                          dates to stay on track.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={
                          !accessToken ||
                          trackerEntries.length === 0 ||
                          trackerLoading
                        }
                        onClick={async () => {
                          if (!selectedScholarship || !accessToken) {
                            setTrackerError(
                              "You must be signed in to save your progress.",
                            );
                            setTrackerSuccess(null);
                            return;
                          }

                          if (trackerEntries.length === 0) {
                            setTrackerError(
                              "There are no steps to save for this scholarship yet.",
                            );
                            setTrackerSuccess(null);
                            return;
                          }

                          setTrackerError(null);
                          setTrackerSuccess(null);
                          setTrackerLoading(true);

                          try {
                            const payload = {
                              steps: trackerEntries.map((entry) => ({
                                scholarship_id: entry.scholarship_id,
                                scholarship_short_name:
                                  entry.scholarship_short_name,
                                step_id: entry.step_id,
                                step_label: entry.step_label,
                                in_progress: entry.in_progress,
                                completed: entry.completed,
                                due_date: entry.due_date,
                              })),
                            };

                            const saved =
                              await upsertStepTrackerEntriesForScholarship(
                                accessToken,
                                selectedScholarship.id,
                                payload,
                              );
                            setTrackerEntries(saved);
                            setTrackerError(null);
                            setTrackerSuccess("Progress saved.");

                            // Send real email notifications via backend if we have
                            // any notification emails configured for this scholarship.
                            if (googleCalendarEmails.length > 0) {
                              const scholarshipShortName =
                                selectedScholarship.name.length > 20
                                  ? `${selectedScholarship.name.slice(0, 20)}…`
                                  : selectedScholarship.name;
                              try {
                                await sendStepProgressNotifications(accessToken, {
                                  scholarship_id: selectedScholarship.id,
                                  // Use the full scholarship name in emails so it is never truncated.
                                  scholarship_short_name: selectedScholarship.name,
                                  notification_emails: googleCalendarEmails,
                                  steps: saved.map((entry) => ({
                                    step_label: entry.step_label,
                                    in_progress: entry.in_progress,
                                    completed: entry.completed,
                                    due_date: entry.due_date,
                                  })),
                                });
                              } catch (err) {
                                // eslint-disable-next-line no-console
                                console.error(
                                  "Failed to send step progress notifications",
                                  err,
                                );
                              }
                            }
                          } catch (err) {
                            // eslint-disable-next-line no-console
                            console.error("Failed to save step tracker entries", err);
                            const message =
                              (err as any)?.message ??
                              "Unable to save your progress right now. Please try again.";
                            setTrackerError(message);
                            setTrackerSuccess(null);
                          } finally {
                            setTrackerLoading(false);
                          }
                        }}
                        className={`inline-flex items-center justify-center rounded-md px-3 py-1.5 text-xs font-semibold shadow-sm transition ${
                          !accessToken ||
                          trackerEntries.length === 0 ||
                          trackerLoading
                            ? "cursor-not-allowed bg-slate-700 text-slate-300"
                            : "bg-emerald-600 text-white hover:bg-emerald-500"
                        }`}
                      >
                        Save Progress
                      </button>
                    </div>

                    {trackerLoading ? (
                      <p className="text-xs text-slate-300">
                        Loading your step progress…
                      </p>
                    ) : trackerEntries.length === 0 ? (
                      <p className="text-xs text-slate-300">
                        No steps are available to track yet for this scholarship.
                        Create a plan first, then return here to track your progress.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="min-w-full table-fixed border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-700 bg-slate-950/60">
                              <th className="w-1/2 px-2 py-2 text-left font-semibold text-slate-200">
                                Step
                              </th>
                              <th className="w-24 px-2 py-2 text-center font-semibold text-slate-200">
                                In progress
                              </th>
                              <th className="w-24 px-2 py-2 text-center font-semibold text-slate-200">
                                Completed
                              </th>
                              <th className="w-32 px-2 py-2 text-left font-semibold text-slate-200">
                                Due date
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {trackerEntries.map((entry) => {
                              let rowClasses =
                                "border-b border-slate-800 bg-slate-900/80 text-slate-100";
                              let statusLabel: string | null = null;

                              if (entry.due_date) {
                                const due = new Date(entry.due_date);
                                if (!Number.isNaN(due.getTime())) {
                                  const dueOnly = new Date(due);
                                  dueOnly.setHours(0, 0, 0, 0);

                                  const isPast = dueOnly < todayStart;
                                  const isThisWeek =
                                    !isPast &&
                                    dueOnly >= startOfWeek &&
                                    dueOnly <= endOfWeek;

                                  if (isPast) {
                                    rowClasses =
                                      "border-b border-red-500/80 bg-red-950/60 text-red-100";
                                    statusLabel =
                                      "Overdue — finish this step as soon as possible.";
                                  } else if (isThisWeek) {
                                    rowClasses =
                                      "border-b border-amber-500/80 bg-amber-950/60 text-amber-50";
                                    statusLabel =
                                      "Due this week — make time to work on this step.";
                                  }
                                }
                              }

                              return (
                                <tr key={entry.id} className={rowClasses}>
                                  <td className="px-2 py-2 align-top">
                                    <div className="flex flex-col gap-0.5">
                                      <span className="font-medium">
                                        {entry.step_label}
                                      </span>
                                      {statusLabel && (
                                        <span className="text-[11px]">
                                          {statusLabel}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-2 py-2 text-center align-middle">
                                    <input
                                      type="checkbox"
                                      checked={entry.in_progress}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        setTrackerEntries((prev) =>
                                          prev.map((it) =>
                                            it.id === entry.id
                                              ? {
                                                  ...it,
                                                  in_progress: checked,
                                                  // If marking in progress, ensure not completed.
                                                  completed: checked ? false : it.completed,
                                                }
                                              : it,
                                          ),
                                        );
                                        setTrackerSuccess(null);
                                      }}
                                    />
                                  </td>
                                  <td className="px-2 py-2 text-center align-middle">
                                    <input
                                      type="checkbox"
                                      checked={entry.completed}
                                      onChange={(e) => {
                                        const checked = e.target.checked;
                                        setTrackerEntries((prev) =>
                                          prev.map((it) =>
                                            it.id === entry.id
                                              ? {
                                                  ...it,
                                                  completed: checked,
                                                  // If completed, clear in-progress.
                                                  in_progress: checked ? false : it.in_progress,
                                                }
                                              : it,
                                          ),
                                        );
                                        setTrackerSuccess(null);
                                      }}
                                    />
                                  </td>
                                  <td className="px-2 py-2 align-middle">
                                    <input
                                      type="date"
                                      value={entry.due_date ?? ""}
                                      min={todayStr}
                                      onChange={(e) => {
                                        const value = e.target.value || null;
                                        setTrackerEntries((prev) =>
                                          prev.map((it) =>
                                            it.id === entry.id
                                              ? { ...it, due_date: value }
                                              : it,
                                          ),
                                        );
                                        setTrackerSuccess(null);
                                      }}
                                      className="w-full rounded-md border border-slate-600 bg-slate-950 px-2 py-1 text-[11px] text-slate-100 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {trackerError && (
                      <p className="mt-2 text-[11px] text-red-400">
                        {trackerError}
                      </p>
                    )}
                    {trackerSuccess && !trackerError && (
                      <p className="mt-2 text-[11px] text-emerald-400">
                        {trackerSuccess}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-300">
                Select a tracked scholarship above to view its details and
                progress context.
              </p>
            )}
          </>
        )}
      </section>

      {busyDayDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-4 text-xs text-slate-100 shadow-lg">
            <h2 className="mb-2 text-sm font-semibold text-slate-50">
              Busy day alert
            </h2>
            <p className="mb-4 text-slate-200">
              You already have 3 tasks scheduled on this day across your
              roadmap—pick another day when future you is less busy.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setBusyDayDialogOpen(false);
                  setPlannerError(null);
                }}
                className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {submitDateErrorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-4 text-xs text-slate-100 shadow-lg">
            <h2 className="mb-2 text-sm font-semibold text-slate-50">
              Submit date rule
            </h2>
            <p className="mb-4 text-slate-200">
              Your Submit date must be later than all other step dates. Adjust
              the Submit date or move earlier steps to earlier days.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setSubmitDateErrorOpen(false);
                  setPlannerError(null);
                }}
                className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {attachEssayDateErrorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-4 text-xs text-slate-100 shadow-lg">
            <h2 className="mb-2 text-sm font-semibold text-slate-50">
              Attach essay date rule
            </h2>
            <p className="mb-4 text-slate-200">
              Your Attach essay date must be later than your Draft, Review, and
              Finalise essay steps. Adjust those dates so they occur before the
              Attach essay date.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setAttachEssayDateErrorOpen(false);
                  setPlannerError(null);
                }}
                className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {reviewApplicationDateErrorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-4 text-xs text-slate-100 shadow-lg">
            <h2 className="mb-2 text-sm font-semibold text-slate-50">
              Review entire application date rule
            </h2>
            <p className="mb-4 text-slate-200">
              Your Review entire application date must be later than your Fill
              basic information, Attach resume, Attach transcripts, Attach
              recommendation letters, and Attach essay steps. Adjust those
              dates so they all occur before the Review entire application date.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setReviewApplicationDateErrorOpen(false);
                  setPlannerError(null);
                }}
                className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {finaliseEssayDateErrorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-4 text-xs text-slate-100 shadow-lg">
            <h2 className="mb-2 text-sm font-semibold text-slate-50">
              Finalise essay date rule
            </h2>
            <p className="mb-4 text-slate-200">
              Your Finalise essay date must be later than your Draft essay date.
              Adjust those dates so Draft essay occurs before Finalise essay.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setFinaliseEssayDateErrorOpen(false);
                  setPlannerError(null);
                }}
                className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {submitDateErrorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-4 text-xs text-slate-100 shadow-lg">
            <h2 className="mb-2 text-sm font-semibold text-slate-50">
              Submit date rule
            </h2>
            <p className="mb-4 text-slate-200">
              Your Submit date must be later than all other step dates. Adjust
              the Submit date or move earlier steps to earlier days.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setSubmitDateErrorOpen(false);
                  setPlannerError(null);
                }}
                className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function RoadToSuccessPage() {
  return (
    <ProtectedRoute>
      <RoadToSuccessContent />
    </ProtectedRoute>
  );
}