"use client";

import type { FavoriteScholarship } from "@/context/favorites-context";
import { useFavorites } from "@/context/favorites-context";

type Props = {
  scholarship: FavoriteScholarship;
};

export function FavoriteHeartButton({ scholarship }: Props) {
  const { isFavorite, addFavorite, removeFavorite } = useFavorites();

  const favorited = isFavorite(scholarship.id);

  const handleClick = () => {
    if (favorited) {
      removeFavorite(scholarship.id);
    } else {
      addFavorite(scholarship);
    }
  };

  const label = favorited
    ? "Remove from Favorites"
    : "Add to Favorites";

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      className="inline-flex items-center justify-center rounded-full border border-slate-600 bg-slate-900 p-1.5 text-red-500 shadow-sm transition hover:border-red-500 hover:bg-slate-800"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        className="h-5 w-5"
        aria-hidden="true"
      >
        {favorited ? (
          <path
            fill="currentColor"
            d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 
               4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 
               14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 
               6.86-8.55 11.54L12 21.35z"
          />
        ) : (
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            d="M12.1 8.64L12 8.77l-.1-.13C10.14 6.6 7.1 6.24 5.28 8.05c-1.83 1.82-1.83 4.78 
               0 6.6l.11.11L12 21l6.61-6.24.11-.11c1.83-1.82 1.83-4.78 0-6.6C16.9 6.24 13.86 6.6 12.1 8.64z"
          />
        )}
      </svg>
    </button>
  );
}