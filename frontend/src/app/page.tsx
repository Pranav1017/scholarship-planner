const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

type HealthResponse = {
  status?: string;
  database?: string;
  detail?: string;
};

async function fetchHealth(): Promise<{
  statusText: string;
  error?: string;
  detail?: string;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/health`, {
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        statusText: "error",
        error: `HTTP ${res.status} ${res.statusText}`,
      };
    }

    const data: HealthResponse = await res.json();
    return {
      statusText: data.status ?? "unknown",
      detail: data.detail,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown error occurred";
    return {
      statusText: "error",
      error: message,
    };
  }
}

export default async function HomePage() {
  const { statusText, error, detail } = await fetchHealth();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
      <div className="w-full max-w-xl rounded-xl border border-slate-800 bg-slate-900/80 p-8 shadow-lg shadow-slate-950/40">
        <h1 className="mb-4 text-center text-2xl font-semibold text-slate-50">
          Scholarship Planner – Environment Health
        </h1>
        <p className="mb-6 text-center text-sm text-slate-400">
          This page verifies connectivity between the Next.js frontend and the
          FastAPI backend, including the MongoDB connection used by the health
          endpoint.
        </p>

        <div className="flex flex-col items-center gap-2">
          <span className="text-sm font-medium text-slate-400">
            Backend Health Status
          </span>
          <span
            className={`rounded-full px-4 py-1 text-sm font-semibold ${
              statusText === "ok"
                ? "bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/40"
                : "bg-amber-500/10 text-amber-300 ring-1 ring-amber-500/40"
            }`}
          >
            Status: {statusText}
          </span>
        </div>

        <div className="mt-4 text-center text-xs text-slate-500">
          <div>API base URL: {API_BASE_URL}</div>
          {error && (
            <div className="mt-2 text-amber-300">
              Error while calling /api/v1/health: {error}
            </div>
          )}
          {detail && !error && (
            <div className="mt-2 text-amber-300">{detail}</div>
          )}
        </div>
      </div>
    </main>
  );
}