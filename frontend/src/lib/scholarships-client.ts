import { API_BASE_URL } from "@/lib/auth-client";
import type { MatchedScholarship } from "./matching-client";

export type Scholarship = MatchedScholarship;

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
 * Fetch all scholarships ordered by award amount descending.
 *
 * Backend: GET /api/v1/scholarships/
 */
export async function fetchAllScholarships(
  accessToken: string,
): Promise<Scholarship[]> {
  return requestJSON<Scholarship[]>(
    "/api/v1/scholarships/",
    {
      method: "GET",
    },
    accessToken,
  );
}