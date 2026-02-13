import { API_BASE_URL } from "@/lib/auth-client";

export type RoadmapTaskBase = {
  scholarship_id: string;
  scholarship_short_name: string;
  step_id: string;
  step_label: string;
  note?: string | null;
  date: string; // YYYY-MM-DD
  notification_emails?: string[] | null;
};
 
export type RoadmapTaskPayload = {
  tasks: RoadmapTaskBase[];
  notification_emails?: string[] | null;
};

export type RoadmapTask = RoadmapTaskBase & {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
};

export type StepTrackerEntryBase = {
  scholarship_id: string;
  scholarship_short_name: string;
  step_id: string;
  step_label: string;
  in_progress: boolean;
  completed: boolean;
  due_date: string | null; // YYYY-MM-DD or null
};

export type StepTrackerPayload = {
  steps: StepTrackerEntryBase[];
};

export type StepTrackerEntry = StepTrackerEntryBase & {
  id: string;
  user_id: string;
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
 * Replace all roadmap tasks for a given scholarship for the current user.
 * Called when the user clicks "Sync to Google Calendar" from Road to Success.
 */
export async function upsertRoadmapTasksForScholarship(
  accessToken: string,
  scholarshipId: string,
  payload: RoadmapTaskPayload,
): Promise<RoadmapTask[]> {
  const body = JSON.stringify(payload);

  return requestJSON<RoadmapTask[]>(
    `/api/v1/roadmap/scholarships/${encodeURIComponent(scholarshipId)}/tasks`,
    {
      method: "POST",
      body,
    },
    accessToken,
  );
}

/**
 * List all roadmap tasks for the current user across all scholarships.
 * Used to build a consolidated calendar with per-scholarship colors/tooltips.
 */
export async function listMyRoadmapTasks(
  accessToken: string,
): Promise<RoadmapTask[]> {
  return requestJSON<RoadmapTask[]>(
    "/api/v1/roadmap/tasks",
    {},
    accessToken,
  );
}

/**
 * List step tracker entries for a specific scholarship for the current user.
 */
export async function listStepTrackerEntriesForScholarship(
  accessToken: string,
  scholarshipId: string,
): Promise<StepTrackerEntry[]> {
  return requestJSON<StepTrackerEntry[]>(
    `/api/v1/step-tracker/scholarships/${encodeURIComponent(
      scholarshipId,
    )}/steps`,
    {},
    accessToken,
  );
}

/**
 * Replace all step tracker entries for a specific scholarship for the current user.
 */
export async function upsertStepTrackerEntriesForScholarship(
  accessToken: string,
  scholarshipId: string,
  payload: StepTrackerPayload,
): Promise<StepTrackerEntry[]> {
  const body = JSON.stringify(payload);

  return requestJSON<StepTrackerEntry[]>(
    `/api/v1/step-tracker/scholarships/${encodeURIComponent(
      scholarshipId,
    )}/steps`,
    {
      method: "POST",
      body,
    },
    accessToken,
  );
}

export type StepProgressNotificationStep = {
  step_label: string;
  in_progress: boolean;
  completed: boolean;
  due_date: string | null;
};

export type StepProgressNotificationPayload = {
  scholarship_id: string;
  scholarship_short_name: string;
  notification_emails: string[];
  steps: StepProgressNotificationStep[];
};

/**
 * Send step progress email notifications to all configured emails for a scholarship.
 */
export async function sendStepProgressNotifications(
  accessToken: string,
  payload: StepProgressNotificationPayload,
): Promise<void> {
  await requestJSON<void>(
    "/api/v1/notifications/step-progress",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    accessToken,
  );
}