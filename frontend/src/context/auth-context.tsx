"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import {
  API_BASE_URL,
  ApiError,
  AuthTokenResponse,
  AuthUser,
  fetchCurrentUser,
  LoginPayload,
  loginUser,
  RegisterPayload,
  registerUser,
} from "@/lib/auth-client";

type AuthState = {
  user: AuthUser | null;
  accessToken: string | null;
  loading: boolean;
  error: string | null;
};

type AuthContextValue = AuthState & {
  register: (payload: RegisterPayload) => Promise<void>;
  login: (payload: LoginPayload) => Promise<void>;
  logout: () => void;
  refreshCurrentUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const TOKEN_STORAGE_KEY = "scholarship_planner_access_token";

function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeToken(token: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors in MVP
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    accessToken: null,
    loading: true,
    error: null,
  });

  const bootstrap = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setState((prev) => ({
        ...prev,
        accessToken: null,
        user: null,
        loading: false,
        error: null,
      }));
      return;
    }

    try {
      const user = await fetchCurrentUser(token);
      setState({
        user,
        accessToken: token,
        loading: false,
        error: null,
      });
    } catch (err) {
      const message =
        (err as ApiError)?.message ?? "Failed to load current user";
      storeToken(null);
      setState({
        user: null,
        accessToken: null,
        loading: false,
        error: message,
      });
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const register = useCallback(async (payload: RegisterPayload) => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      // Only create the user in the backend; do NOT log them in or set user state.
      await registerUser(payload);
      setState((prev) => ({
        ...prev,
        loading: false,
        error: null,
      }));
    } catch (err) {
      const rawMessage = (err as ApiError)?.message ?? (err as Error)?.message;
      const message =
        rawMessage === "Failed to fetch"
          ? `Cannot reach the backend. Make sure it is running at ${API_BASE_URL}.`
          : rawMessage ?? "Registration failed. Please try again.";
      setState((prev) => ({
        ...prev,
        loading: false,
        error: message,
      }));
      throw err;
    }
  }, []);

  const login = useCallback(async (payload: LoginPayload) => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const tokenResponse: AuthTokenResponse = await loginUser(payload);
      const accessToken = tokenResponse.access_token;
      storeToken(accessToken);
      const user = await fetchCurrentUser(accessToken);

      setState({
        user,
        accessToken,
        loading: false,
        error: null,
      });
    } catch (err) {
      const rawMsg = (err as ApiError)?.message ?? (err as Error)?.message;
      const message =
        rawMsg === "Failed to fetch"
          ? `Cannot reach the backend. Make sure it is running at ${API_BASE_URL}.`
          : rawMsg ?? "Login failed. Please try again.";
      storeToken(null);
      setState((prev) => ({
        ...prev,
        user: null,
        accessToken: null,
        loading: false,
        error: message,
      }));
      throw err;
    }
  }, []);

  const logout = useCallback(() => {
    storeToken(null);
    setState({
      user: null,
      accessToken: null,
      loading: false,
      error: null,
    });
  }, []);

  const refreshCurrentUser = useCallback(async () => {
    const token = state.accessToken ?? getStoredToken();
    if (!token) {
      setState((prev) => ({
        ...prev,
        user: null,
        accessToken: null,
      }));
      return;
    }

    try {
      const user = await fetchCurrentUser(token);
      setState((prev) => ({
        ...prev,
        user,
        accessToken: token,
        error: null,
      }));
    } catch (err) {
      const message =
        (err as ApiError)?.message ?? "Failed to refresh current user";
      storeToken(null);
      setState((prev) => ({
        ...prev,
        user: null,
        accessToken: null,
        error: message,
      }));
      throw err;
    }
  }, [state.accessToken]);

  const value: AuthContextValue = {
    ...state,
    register,
    login,
    logout,
    refreshCurrentUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}