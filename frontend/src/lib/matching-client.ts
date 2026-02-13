import { API_BASE_URL } from "@/lib/auth-client";

export type MatchedScholarship = {
  id: string;
  name: string;
  provider: string | null;
  description: string | null;
  award_amount: number | null;
  currency: string;
  deadline_at: string | null;
  year: number | null;
  is_active: boolean;
  min_age: number | null;
  max_age: number | null;
  citizenship_required: string | null;
  eligible_regions: string[] | null;
  eligible_majors: string[] | null;
  income_band_required: string | null;
  application_url: string | null;
  created_at: string;
  updated_at: string;
};

export type ApiError = {
  message: string;
  status?: number;
};

async function requestJSON<T>(
  path: string,
  options: RequestInit = {},
  accessToken: string,
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
    Authorization: `Bearer ${accessToken}`,
  };

  const res = await fetch(url, {
    ...options,
    headers,
  });

  let payload: any = null;
  const text = await res.text();
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!res.ok) {
    const detail =
      payload && typeof payload === "object" && "detail" in payload
        ? (payload as any).detail
        : payload;

    const message =
      typeof detail === "string"
        ? detail
        : typeof payload === "string"
          ? payload
          : `Request failed with status ${res.status}`;

    const error: ApiError = { message, status: res.status };
    throw error;
  }

  return payload as T;
}

/**
 * Run matching for the current user using their saved profile.
 *
 * Backend: POST /api/v1/matching/run
 */
export async function runMatching(
  accessToken: string,
): Promise<MatchedScholarship[]> {
  return requestJSON<MatchedScholarship[]>(
    "/api/v1/matching/run",
    {
      method: "POST",
      body: JSON.stringify({}),
    },
    accessToken,
  );
}