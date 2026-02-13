const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export type AuthUser = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  notifications_enabled: boolean;
  created_at: string;
  updated_at: string;
};

export type AuthTokenResponse = {
  access_token: string;
  token_type: string;
};

export type ApiError = {
  message: string;
  status?: number;
};

async function requestJSON<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string | null,
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (accessToken) {
    (headers as Record<string, string>).Authorization = `Bearer ${accessToken}`;
  }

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

export type RegisterPayload = {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  notifications_enabled?: boolean;
};

export async function registerUser(
  payload: RegisterPayload,
): Promise<AuthUser> {
  const body = JSON.stringify({
    first_name: payload.first_name,
    last_name: payload.last_name,
    email: payload.email,
    password: payload.password,
    notifications_enabled:
      payload.notifications_enabled !== undefined
        ? payload.notifications_enabled
        : true,
  });

  return requestJSON<AuthUser>("/api/v1/auth/register", {
    method: "POST",
    body,
  });
}

export type LoginPayload = {
  email: string;
  password: string;
};

export async function loginUser(
  payload: LoginPayload,
): Promise<AuthTokenResponse> {
  const body = JSON.stringify({
    email: payload.email,
    password: payload.password,
  });

  return requestJSON<AuthTokenResponse>("/api/v1/auth/login", {
    method: "POST",
    body,
  });
}

export async function fetchCurrentUser(
  accessToken: string | null,
): Promise<AuthUser> {
  if (!accessToken) {
    throw {
      message: "No access token provided",
    } as ApiError;
  }

  return requestJSON<AuthUser>("/api/v1/users/me", {}, accessToken);
}

export { API_BASE_URL };