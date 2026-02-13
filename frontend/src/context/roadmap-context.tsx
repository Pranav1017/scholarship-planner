"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type TrackedScholarship = {
  id: string;
  name: string;
  provider?: string | null;
  description?: string | null;
  award_amount?: number | null;
  currency?: string | null;
  deadline_at?: string | null;
  application_url?: string | null;
};

type RoadmapState = {
  tracked: TrackedScholarship[];
  selectedId: string | null;
};

type RoadmapContextValue = {
  tracked: TrackedScholarship[];
  selectedId: string | null;
  isTracked: (id: string) => boolean;
  startTracking: (scholarship: TrackedScholarship) => void;
  selectTracked: (id: string) => void;
  clearSelected: () => void;
  getTrackedById: (id: string) => TrackedScholarship | undefined;
};

const RoadmapContext = createContext<RoadmapContextValue | undefined>(
  undefined,
);

const STORAGE_KEY = "scholarship_planner_roadmap";

export function RoadmapProvider({ children }: { children: ReactNode }) {
  const [tracked, setTracked] = useState<TrackedScholarship[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as RoadmapState;
      if (parsed && Array.isArray(parsed.tracked)) {
        setTracked(parsed.tracked);
        setSelectedId(parsed.selectedId ?? null);
      }
    } catch {
      // ignore corrupted storage
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const state: RoadmapState = { tracked, selectedId };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }, [tracked, selectedId]);

  const isTracked = (id: string): boolean =>
    tracked.some((s) => s.id === id);

  const startTracking = (scholarship: TrackedScholarship) => {
    setTracked((prev) => {
      if (prev.some((s) => s.id === scholarship.id)) {
        return prev;
      }
      return [...prev, scholarship];
    });
    setSelectedId(scholarship.id);
  };

  const selectTracked = (id: string) => {
    if (!tracked.some((s) => s.id === id)) {
      return;
    }
    setSelectedId(id);
  };

  const clearSelected = () => {
    setSelectedId(null);
  };

  const getTrackedById = (id: string) => tracked.find((s) => s.id === id);

  const value: RoadmapContextValue = {
    tracked,
    selectedId,
    isTracked,
    startTracking,
    selectTracked,
    clearSelected,
    getTrackedById,
  };

  return (
    <RoadmapContext.Provider value={value}>
      {children}
    </RoadmapContext.Provider>
  );
}

export function useRoadmap(): RoadmapContextValue {
  const ctx = useContext(RoadmapContext);
  if (!ctx) {
    throw new Error("useRoadmap must be used within a RoadmapProvider");
  }
  return ctx;
}