"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useAuth } from "@/context/auth-context";
import {
  getMyProfile,
  Profile,
  upsertMyProfile,
  SavedProfile,
  listSavedProfiles,
  createSavedProfile,
  updateSavedProfile,
} from "@/lib/profile-client";
import { COUNTRIES, US_STATES } from "@/lib/countries";
import {
  MatchedScholarship,
  runMatching,
} from "@/lib/matching-client";
import { FavoriteHeartButton } from "@/components/FavoriteHeartButton";
import { useRoadmap } from "@/context/roadmap-context";

type FormState = {
  age: string;
  citizenship: string;
  income_range: string;
  region: string;
  intended_major: string;
};

function mapBackendCitizenshipToCountry(
  citizenship: string | null | undefined,
): string {
  if (!citizenship) return "";
  const lower = citizenship.toLowerCase();

  // Map common backend citizenship values to a concrete country for the dropdown.
  if (lower === "us citizen" || lower === "u.s. citizen") {
    return "United States";
  }

  // For broader categories (e.g., "Non-US Citizen", "Any", regional labels),
  // fall back to empty selection so the user can choose an appropriate country.
  return "";
}

function normalizeCitizenshipForBackend(country: string): string | null {
  if (!country) return null;
  const lower = country.toLowerCase().trim();

  // Map selected country to backend-friendly citizenship strings that
  // align with the scholarship dataset.
  const isUS =
    lower === "united states" ||
    lower === "united states of america" ||
    lower === "usa" ||
    lower === "us";

  if (isUS) {
    // For US selections, store a citizenship value that matches the data set.
    return "US Citizen";
  }

  // For any non-US country, use a generic label that appears in the data.
  // "US or Eligible Non-Citizen" is used by many federal scholarships and
  // represents non-US citizens who are still eligible.
  return "US or Eligible Non-Citizen";
}

function toFormState(profile: Profile | null): FormState {
  return {
    age: profile?.age != null ? String(profile.age) : "",
    citizenship: mapBackendCitizenshipToCountry(profile?.citizenship),
    income_range: profile?.income_range ?? "",
    region: profile?.region ?? "",
    intended_major: profile?.intended_major ?? "",
  };
}

function parseFormState(form: FormState) {
  const normalizedCitizenship = normalizeCitizenshipForBackend(
    form.citizenship,
  );

  // If the user selected a US country but did not specify a region,
  // default region to "All States" to better align with scholarship data.
  const lowerCountry = form.citizenship
    ? form.citizenship.toLowerCase().trim()
    : "";
  const isUSCountry =
    lowerCountry === "united states" ||
    lowerCountry === "united states of america" ||
    lowerCountry === "usa" ||
    lowerCountry === "us";

  let region: string | null = form.region || null;
  if (!region && isUSCountry) {
    region = "All States";
  }

  return {
    age: form.age ? Number(form.age) : null,
    citizenship: normalizedCitizenship,
    income_range: form.income_range || null,
    region,
    intended_major: form.intended_major || null,
  };
}

function ProfileContent() {
  const router = useRouter();
  const { accessToken } = useAuth();
  const { isTracked, startTracking, selectTracked } = useRoadmap();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState<FormState>(toFormState(null));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);
  const [selectedSavedProfileId, setSelectedSavedProfileId] =
    useState<string>("");

  const [matches, setMatches] = useState<MatchedScholarship[]>([]);
  const [matchingLoading, setMatchingLoading] = useState(false);
  const [matchingError, setMatchingError] = useState<string | null>(null);
  const [hasRunMatching, setHasRunMatching] = useState(false);

  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveProfileName, setSaveProfileName] = useState("");
  const [saveDialogError, setSaveDialogError] = useState<string | null>(null);
  const [saveMode, setSaveMode] = useState<"new" | "update">("new");

  const [majors, setMajors] = useState<string[]>([]);
  const [majorInput, setMajorInput] = useState("");

  const selectedSavedProfile =
    savedProfiles.find((sp) => sp.id === selectedSavedProfileId) ?? null;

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
        const p = await getMyProfile(accessToken);
        const saved = await listSavedProfiles(accessToken);

        if (!isMounted) return;

        setProfile(p);
        setForm(toFormState(p));
        setSavedProfiles(saved);

        const initialMajors =
          p?.intended_major && p.intended_major.trim().length > 0
            ? p.intended_major
                .split(",")
                .map((m) => m.trim())
                .filter(Boolean)
            : [];
        setMajors(initialMajors);

        if (saved.length > 0) {
          setSelectedSavedProfileId((prev) =>
            prev && saved.some((sp) => sp.id === prev)
              ? prev
              : saved[0].id,
          );
        }
      } catch (err) {
        const message =
          (err as any)?.message ?? "Failed to load profile. Please try again.";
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

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken) return;

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const payload = parseFormState(form);
      const updated = await upsertMyProfile(accessToken, payload);
      setProfile(updated);
      setForm(toFormState(updated));

      const nextMajors =
        updated.intended_major && updated.intended_major.trim().length > 0
          ? updated.intended_major
              .split(",")
              .map((m) => m.trim())
              .filter(Boolean)
          : [];
      setMajors(nextMajors);

      setSuccess("Profile saved successfully.");
    } catch (err) {
      const message =
        (err as any)?.message ?? "Failed to save profile. Please try again.";
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  async function handleFindScholarships() {
    if (!accessToken) return;

    // Persist the latest profile before running matching so the backend
    // uses the most up-to-date eligibility information.
    setSaving(true);
    setError(null);
    setSuccess(null);
    setMatchingError(null);

    try {
      const payload = parseFormState(form);
      const updated = await upsertMyProfile(accessToken, payload);
      setProfile(updated);

      const nextMajors =
        updated.intended_major && updated.intended_major.trim().length > 0
          ? updated.intended_major
              .split(",")
              .map((m) => m.trim())
              .filter(Boolean)
          : [];
      setMajors(nextMajors);

      setSuccess("Profile saved successfully.");

      setMatchingLoading(true);
      const results = await runMatching(accessToken);
      setMatches(results);
      setHasRunMatching(true);
    } catch (err) {
      const message =
        (err as any)?.message ??
        "Failed to find scholarships. Please try again.";
      setMatchingError(message);
      setHasRunMatching(true);
    } finally {
      setSaving(false);
      setMatchingLoading(false);
    }
  }

  function updateField<K extends keyof FormState>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function syncMajorsFromString(value: string | null | undefined) {
    const parsed =
      value && value.trim().length > 0
        ? value
            .split(",")
            .map((m) => m.trim())
            .filter(Boolean)
        : [];
    setMajors(parsed);
  }

  function addMajorFromInput() {
    const trimmed = majorInput.trim();
    if (!trimmed) return;

    // Prevent duplicates (case-insensitive)
    if (majors.some((m) => m.toLowerCase() === trimmed.toLowerCase())) {
      setMajorInput("");
      return;
    }

    const next = [...majors, trimmed];
    setMajors(next);
    setMajorInput("");
    setForm((prev) => ({
      ...prev,
      intended_major: next.join(", "),
    }));
  }

  function removeMajor(value: string) {
    const next = majors.filter((m) => m !== value);
    setMajors(next);
    setForm((prev) => ({
      ...prev,
      intended_major: next.length > 0 ? next.join(", ") : "",
    }));
  }

  function handleSelectSavedProfile(id: string) {
    setSelectedSavedProfileId(id);
    const saved = savedProfiles.find((sp) => sp.id === id);
    if (!saved) return;

    setForm({
      age: saved.age != null ? String(saved.age) : "",
      citizenship: mapBackendCitizenshipToCountry(saved.citizenship),
      income_range: saved.income_range ?? "",
      region: saved.region ?? "",
      intended_major: saved.intended_major ?? "",
    });
    syncMajorsFromString(saved.intended_major);
    setSuccess(`Loaded saved profile "${saved.name}".`);
    setError(null);
  }

  function openSaveProfileDialog() {
    // Pre-fill the name with the currently selected saved profile (if any),
    // otherwise leave it blank so the user can create a new named profile.
    setSaveProfileName(selectedSavedProfile?.name ?? "");
    setSaveMode(selectedSavedProfile ? "update" : "new");
    setSaveDialogError(null);
    setSaveDialogOpen(true);
  }

  async function handleConfirmSaveProfile() {
    if (!accessToken) return;

    const trimmed = saveProfileName.trim();

    if (!trimmed) {
      setSaveDialogError("Please enter a name for this profile.");
      return;
    }

    if (saveMode === "update" && !selectedSavedProfile) {
      setSaveDialogError(
        "Select a saved profile to update, or choose 'Save as a new profile'.",
      );
      return;
    }

    setSaving(true);
    setError(null);
    setSaveDialogError(null);
    setSuccess(null);

    try {
      const payload = parseFormState(form);
      const updatedProfile = await upsertMyProfile(accessToken, payload);
      setProfile(updatedProfile);
      setForm(toFormState(updatedProfile));
      syncMajorsFromString(updatedProfile.intended_major);

      if (saveMode === "update" && selectedSavedProfile) {
        const updatedSaved = await updateSavedProfile(
          accessToken,
          selectedSavedProfile.id,
          {
            ...payload,
            name: trimmed,
          },
        );

        setSavedProfiles((prev) =>
          prev.map((sp) => (sp.id === updatedSaved.id ? updatedSaved : sp)),
        );
        setSelectedSavedProfileId(updatedSaved.id);
        setSuccess("Saved profile updated successfully.");
      } else {
        const saved = await createSavedProfile(accessToken, {
          ...payload,
          name: trimmed,
        });

        setSavedProfiles((prev) => [saved, ...prev]);
        setSelectedSavedProfileId(saved.id);
        setSuccess("Profile saved successfully.");
      }

      setSaveDialogOpen(false);
    } catch (err) {
      const message =
        (err as any)?.message ?? "Failed to save profile. Please try again.";
      setSaveDialogError(message);
    } finally {
      setSaving(false);
    }
  }
 
  const lowerCountry = form.citizenship
    ? form.citizenship.toLowerCase().trim()
    : "";
  const isUSCountrySelected =
    lowerCountry === "united states" ||
    lowerCountry === "united states of america" ||
    lowerCountry === "usa" ||
    lowerCountry === "us";
 
  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 pt-6 pb-12">
      <section className="mb-6 rounded-xl border border-slate-800 bg-slate-900/80 p-6 shadow-lg shadow-slate-950/40">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="mb-1 text-2xl font-semibold text-slate-50">
              Your Eligibility Profile
            </h1>
            <p className="text-sm text-slate-400">
              Tell us a bit about your background so we can match you to
              scholarships that fit your situation.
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
        {loading ? (
          <p className="text-sm text-slate-300">Loading profile…</p>
        ) : (
          <>
            {error && (
              <div className="mb-3 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}

            {success && (
              <div className="mb-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                {success}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-end justify-between gap-3">
                <div className="flex-1 space-y-1">
                  <label
                    htmlFor="saved_profile"
                    className="block text-xs font-medium uppercase tracking-wide text-slate-300"
                  >
                    Saved profiles
                  </label>
                  <select
                    id="saved_profile"
                    value={selectedSavedProfileId}
                    onChange={(e) => handleSelectSavedProfile(e.target.value)}
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                  >
                    <option value="">
                      {savedProfiles.length === 0
                        ? "No saved profiles yet"
                        : "Select a saved profile"}
                    </option>
                    {savedProfiles.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="w-28 space-y-1">
                  <label
                    htmlFor="age"
                    className="block text-xs font-medium uppercase tracking-wide text-slate-300"
                  >
                    Age
                  </label>
                  <input
                    id="age"
                    type="number"
                    min={13}
                    max={120}
                    value={form.age}
                    onChange={(e) => updateField("age", e.target.value)}
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                    placeholder="18"
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <label
                    htmlFor="citizenship"
                    className="block text-xs font-medium uppercase tracking-wide text-slate-300"
                  >
                    Citizenship / Residency
                  </label>
                  <select
                    id="citizenship"
                    value={form.citizenship}
                    onChange={(e) => updateField("citizenship", e.target.value)}
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                  >
                    <option value="">Select your country</option>
                    {COUNTRIES.map((country) => (
                      <option key={country} value={country}>
                        {country}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="flex-1 space-y-1">
                  <label
                    htmlFor="income_range"
                    className="block text-xs font-medium uppercase tracking-wide text-slate-300"
                  >
                    Household income range
                  </label>
                  <input
                    id="income_range"
                    type="text"
                    value={form.income_range}
                    onChange={(e) =>
                      updateField("income_range", e.target.value)
                    }
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                    placeholder="e.g., <$40k, $40k–$80k, >$80k"
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <label
                    htmlFor="region"
                    className="block text-xs font-medium uppercase tracking-wide text-slate-300"
                  >
                    US State
                  </label>
                  <select
                    id="region"
                    value={form.region}
                    onChange={(e) => updateField("region", e.target.value)}
                    disabled={!isUSCountrySelected}
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500"
                  >
                    <option value="">
                      Select your state (or choose "All States")
                    </option>
                    {US_STATES.map((state) => (
                      <option key={state} value={state}>
                        {state}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="intended_major"
                  className="block text-xs font-medium uppercase tracking-wide text-slate-300"
                >
                  Intended major / field of study
                </label>
                <input
                  id="intended_major"
                  type="text"
                  value={majorInput}
                  onChange={(e) => setMajorInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addMajorFromInput();
                    }
                  }}
                  onBlur={() => {
                    if (majorInput.trim()) {
                      addMajorFromInput();
                    }
                  }}
                  className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                  placeholder="Type a major and press Enter to add (e.g., Computer Science)"
                />
                {majors.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {majors.map((m) => (
                      <span
                        key={m}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-100"
                      >
                        <span>{m}</span>
                        <button
                          type="button"
                          onClick={() => removeMajor(m)}
                          className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-[10px] text-slate-100 hover:bg-slate-600"
                          aria-label={`Remove major ${m}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={openSaveProfileDialog}
                  disabled={saving}
                  className="inline-flex items-center justify-center rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-sky-800"
                >
                  {saving ? "Saving…" : "Save profile"}
                </button>

                <button
                  type="button"
                  onClick={handleFindScholarships}
                  className="inline-flex items-center justify-center rounded-md border border-sky-500/60 bg-slate-900 px-4 py-2 text-sm font-semibold text-sky-300 shadow-sm transition hover:border-sky-400 hover:text-sky-200"
                >
                  {matchingLoading ? "Finding scholarships…" : "Find scholarships"}
                </button>
              </div>
            </form>

            {saveDialogOpen && (
              <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60">
                <div className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-6 shadow-xl shadow-slate-950/60">
                  <h2 className="mb-2 text-sm font-semibold text-slate-50">
                    Save profile
                  </h2>
                  <p className="mb-4 text-xs text-slate-400">
                    Choose whether to create a new saved profile or update the
                    one you currently have selected, then give it a clear name.
                  </p>

                  {savedProfiles.length > 0 && (
                    <div className="mb-4 space-y-2 text-xs text-slate-300">
                      <p className="font-semibold text-slate-200">Save options</p>
                      <div className="space-y-1">
                        <label className="flex items-center gap-2">
                          <input
                            type="radio"
                            className="h-3 w-3 accent-sky-500"
                            checked={saveMode === "new"}
                            onChange={() => setSaveMode("new")}
                          />
                          <span>Save as a new profile</span>
                        </label>
                        <label
                          className={`flex items-center gap-2 ${
                            !selectedSavedProfile ? "opacity-50" : ""
                          }`}
                        >
                          <input
                            type="radio"
                            className="h-3 w-3 accent-sky-500"
                            checked={saveMode === "update"}
                            onChange={() =>
                              selectedSavedProfile && setSaveMode("update")
                            }
                            disabled={!selectedSavedProfile}
                          />
                          <span>
                            Update selected profile
                            {selectedSavedProfile
                              ? ` (“${selectedSavedProfile.name}”)`
                              : ""}
                          </span>
                        </label>
                      </div>
                    </div>
                  )}

                  {saveDialogError && (
                    <div className="mb-3 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                      {saveDialogError}
                    </div>
                  )}

                  <div className="space-y-2">
                    <label
                      htmlFor="saved_profile_name"
                      className="block text-xs font-medium uppercase tracking-wide text-slate-300"
                    >
                      Profile name
                    </label>
                    <input
                      id="saved_profile_name"
                      type="text"
                      value={saveProfileName}
                      onChange={(e) => setSaveProfileName(e.target.value)}
                      className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-50 outline-none ring-0 transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                      placeholder="e.g., Fall 2026 STEM, In-state"
                    />
                  </div>

                  <div className="mt-5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSaveDialogOpen(false)}
                      className="inline-flex items-center justify-center rounded-md border border-slate-600 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-sm transition hover:border-slate-500 hover:text-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmSaveProfile}
                      disabled={saving}
                      className="inline-flex items-center justify-center rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:bg-sky-800"
                    >
                      {saving ? "Saving…" : "Save"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-8 border-t border-slate-800 pt-6">
              <h2 className="mb-2 text-lg font-semibold text-slate-50">
                Matched Scholarships
              </h2>
              <p className="mb-4 text-sm text-slate-400">
                Based on your saved eligibility profile. Adjust your details above
                and click "Find scholarships" to refresh these results.
              </p>

              {matchingLoading ? (
                <p className="text-sm text-slate-300">Running matching…</p>
              ) : matchingError ? (
                <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  {matchingError}
                </div>
              ) : hasRunMatching && matches.length === 0 ? (
                <p className="text-sm text-slate-300">
                  No scholarships matched your current profile yet. Try broadening
                  your eligibility details or check back later as more scholarships
                  are added.
                </p>
              ) : matches.length > 0 ? (
                <ul className="space-y-4">
                  {matches.map((s) => {
                    const inProgress = isTracked(s.id);

                    return (
                      <li
                        key={s.id}
                        className="rounded-lg border border-slate-800 bg-slate-900/80 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="text-sm font-semibold text-slate-50">
                              {s.name}
                            </h3>
                            {s.provider && (
                              <p className="text-xs text-slate-400">
                                {s.provider}
                              </p>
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
                            {s.eligible_regions &&
                              s.eligible_regions.length > 0 && (
                                <span className="rounded-full border border-slate-700 px-2 py-0.5">
                                  Regions: {s.eligible_regions.join(", ")}
                                </span>
                              )}
                            {s.eligible_majors &&
                              s.eligible_majors.length > 0 && (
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
              ) : null}
            </div>
          </>
        )}
      </section>
    </main>
  );
}

export default function ProfilePage() {
  return (
    <ProtectedRoute>
      <ProfileContent />
    </ProtectedRoute>
  );
}