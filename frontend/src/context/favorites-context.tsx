"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { MatchedScholarship } from "@/lib/matching-client";

export type FavoriteScholarship = MatchedScholarship;

type FavoritesContextValue = {
  favorites: FavoriteScholarship[];
  isFavorite: (id: string) => boolean;
  addFavorite: (scholarship: FavoriteScholarship) => void;
  removeFavorite: (id: string) => void;
};

const FavoritesContext = createContext<FavoritesContextValue | undefined>(
  undefined,
);

const STORAGE_KEY = "scholarship_planner_favorites";

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<FavoriteScholarship[]>([]);

  // Load from localStorage on first client render
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as FavoriteScholarship[];
      if (Array.isArray(parsed)) {
        setFavorites(parsed);
      }
    } catch {
      // Ignore corrupted storage
    }
  }, []);

  // Persist to localStorage whenever favorites change
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore storage errors
    }
  }, [favorites]);

  const isFavorite = (id: string): boolean =>
    favorites.some((f) => f.id === id);

  const addFavorite = (scholarship: FavoriteScholarship) => {
    setFavorites((prev) => {
      if (prev.some((f) => f.id === scholarship.id)) {
        return prev;
      }
      return [...prev, scholarship];
    });
  };

  const removeFavorite = (id: string) => {
    setFavorites((prev) => prev.filter((f) => f.id !== id));
  };

  const value: FavoritesContextValue = {
    favorites,
    isFavorite,
    addFavorite,
    removeFavorite,
  };

  return (
    <FavoritesContext.Provider value={value}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext);
  if (!ctx) {
    throw new Error("useFavorites must be used within a FavoritesProvider");
  }
  return ctx;
}