import { API_BASE_URL } from "@/lib/auth-client";

export type Profile = {
  id: string;
  user_id: string;
  age: number | null;
  citizenship: string | null;
  income_range: string | null;
  region: string | null;
  intended_major: string | null;
  created_at: string;
  updated_at: string;
};

export type ProfilePayload = {
  age?: number | null;
  citizenship?: string | null;
  income_range?: string | null;
  region?: string | null;
  intended_major?: string | null;
};

export type SavedProfile = {
  id: string;
  user_id: string;
  name: string;
  age: number | null;
  citizenship: string | null;
  income_range: string | null;
  region: string | null;
  intended_major: string | null;
  created_at: string;
  updated_at: string;
};

export type SavedProfilePayload = ProfilePayload & {
  name: string;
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

export async function getMyProfile(
  accessToken: string,
): Promise<Profile | null> {
  try {
    return await requestJSON<Profile>("/api/v1/profile/me", {}, accessToken);
  } catch (err) {
    const status = (err as ApiError)?.status;
    if (status === 404) {
      // No profile yet; treat as null rather than error.
      return null;
    }
    throw err;
  }
}

export async function upsertMyProfile(
  accessToken: string,
  payload: ProfilePayload,
): Promise<Profile> {
  const body = JSON.stringify(payload);

  return requestJSON<Profile>(
    "/api/v1/profile/me",
    {
      method: "PUT",
      body,
    },
    accessToken,
  );
}

export async function listSavedProfiles(
  accessToken: string,
): Promise<SavedProfile[]> {
  return requestJSON<SavedProfile[]>(
    "/api/v1/profile/saved",
    {},
    accessToken,
  );
}

export async function createSavedProfile(
  accessToken: string,
  payload: SavedProfilePayload,
): Promise<SavedProfile> {
  const body = JSON.stringify(payload);

  return requestJSON<SavedProfile>(
    "/api/v1/profile/saved",
    {
      method: "POST",
      body,
    },
    accessToken,
  );
}

export async function updateSavedProfile(
  accessToken: string,
  id: string,
  payload: SavedProfilePayload,
): Promise<SavedProfile> {
  const body = JSON.stringify(payload);

  return requestJSON<SavedProfile>(
    `/api/v1/profile/saved/${id}`,
    {
      method: "PATCH",
      body,
    },
    accessToken,
  );
}