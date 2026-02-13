"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";

export function Header() {
  const router = useRouter();
  const { user, logout, loading } = useAuth();

  function handleLogout() {
    logout();
    router.push("/auth/login");
  }

  return (
    <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-sm">
      <div className="px-4 py-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="flex items-center gap-2 text-sm font-semibold text-slate-50 hover:text-sky-300"
          >
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-sky-600 text-xs font-bold text-white">
              SP
            </span>
            <span>Scholarship Planner</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-slate-300">
            {!user && !loading && (
              <div className="flex items-center gap-3">
                <a
                  href="/auth/login"
                  className="rounded-md px-2 py-1 font-medium text-sky-400 hover:text-sky-300"
                >
                  Log in
                </a>
                <a
                  href="/auth/register"
                  className="rounded-md bg-sky-600 px-3 py-1 font-medium text-white shadow-sm hover:bg-sky-500"
                >
                  Sign up
                </a>
              </div>
            )}

            {user && (
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-slate-400">
                  Signed in as{" "}
                  <span className="font-semibold text-slate-50">
                    {user.email}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-md border border-slate-700 px-3 py-1 font-medium text-xs text-slate-200 hover:border-red-500 hover:text-red-300"
                >
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>

        {user && (
          <nav className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <Link
              href="/profile"
              className="rounded-md border border-slate-600 bg-slate-900 px-3 py-1.5 font-semibold text-slate-100 shadow-sm transition hover:border-sky-500 hover:text-sky-200"
            >
              Eligibility Profile
            </Link>
            <Link
              href="/favorites"
              className="rounded-md border border-slate-600 bg-slate-900 px-3 py-1.5 font-semibold text-slate-100 shadow-sm transition hover:border-sky-500 hover:text-sky-200"
            >
              My Favorites
            </Link>
            <Link
              href="/road-to-success"
              className="rounded-md border border-slate-600 bg-slate-900 px-3 py-1.5 font-semibold text-slate-100 shadow-sm transition hover:border-sky-500 hover:text-sky-200"
            >
              Road to Success
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}