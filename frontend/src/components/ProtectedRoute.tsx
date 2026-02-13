"use client";

import { ReactNode, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";

type ProtectedRouteProps = {
  children: ReactNode;
  redirectTo?: string;
};

/**
 * Client-side guard for authenticated pages.
 *
 * Usage:
 *   export default function DashboardPage() {
 *     return (
 *       <ProtectedRoute>
 *         <DashboardContent />
 *       </ProtectedRoute>
 *     );
 *   }
 */
export function ProtectedRoute({
  children,
  redirectTo = "/auth/login",
}: ProtectedRouteProps) {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !user) {
      router.replace(redirectTo);
    }
  }, [loading, user, redirectTo, router]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
        <div className="text-sm text-slate-300">
          Checking your session...
        </div>
      </main>
    );
  }

  if (!user) {
    // While redirecting, render nothing (or a minimal placeholder)
    return null;
  }

  return <>{children}</>;
}