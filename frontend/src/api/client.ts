/** Typed fetch of the JSON API. Field names stay snake_case. */

export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;
  readonly offline: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      fields?: Record<string, string>;
      offline?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status ?? 0;
    this.fields = options.fields ?? {};
    this.offline = options.offline ?? false;
  }
}

function parseDetail(data: unknown): Record<string, string> {
  if (!data || typeof data !== "object") return {};
  const detail = (data as { detail?: unknown }).detail;
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    const fields: Record<string, string> = {};
    for (const [key, value] of Object.entries(detail)) {
      fields[key] = typeof value === "string" ? value : String(value);
    }
    return fields;
  }
  if (typeof detail === "string") {
    return { _: detail };
  }
  return {};
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError("Can't reach Accountable.", { offline: true });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const fields = parseDetail(data);
    const message =
      Object.values(fields)[0] ??
      (typeof data === "object" && data && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `Request failed (${response.status})`);
    throw new ApiError(message, { status: response.status, fields });
  }

  // Vite SPA fallback can return HTML 200 when the /api proxy is down.
  if (typeof data === "string") {
    throw new ApiError("Can't reach Accountable.", { offline: true });
  }

  return data as T;
}

export const organizationsApi = {
  list: () => apiFetch<import("./types").OrganizationListItem[]>("/api/organizations"),
  get: (id: number) =>
    apiFetch<import("./types").OrganizationDetail>(`/api/organizations/${id}`),
  create: (body: import("./types").OrganizationInput) =>
    apiFetch<import("./types").OrganizationDetail>("/api/organizations", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (id: number, body: Partial<import("./types").OrganizationInput>) =>
    apiFetch<import("./types").OrganizationDetail>(`/api/organizations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePreview: (id: number) =>
    apiFetch<import("./types").DeletePreview>(
      `/api/organizations/${id}/delete-preview`,
    ),
  remove: (id: number) =>
    apiFetch<import("./types").DeletePreview>(`/api/organizations/${id}`, {
      method: "DELETE",
    }),
};

export const contactsApi = {
  list: () => apiFetch<import("./types").ContactListItem[]>("/api/contacts"),
  get: (id: number) =>
    apiFetch<import("./types").ContactDetail>(`/api/contacts/${id}`),
  create: (body: import("./types").ContactInput) =>
    apiFetch<import("./types").ContactDetail>("/api/contacts", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (id: number, body: Partial<import("./types").ContactInput>) =>
    apiFetch<import("./types").ContactDetail>(`/api/contacts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  timeline: (id: number) =>
    apiFetch<import("./types").TimelineEntry[]>(`/api/contacts/${id}/timeline`),
  deletePreview: (id: number) =>
    apiFetch<import("./types").ContactDeletePreview>(
      `/api/contacts/${id}/delete-preview`,
    ),
  remove: (id: number) =>
    apiFetch<import("./types").ContactDeletePreview>(`/api/contacts/${id}`, {
      method: "DELETE",
    }),
};

export const dealsApi = {
  list: () => apiFetch<import("./types").DealListItem[]>("/api/deals"),
  get: (id: number) => apiFetch<import("./types").DealDetail>(`/api/deals/${id}`),
  create: (body: import("./types").DealInput) =>
    apiFetch<import("./types").DealDetail>("/api/deals", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (id: number, body: Partial<import("./types").DealInput>) =>
    apiFetch<import("./types").DealDetail>(`/api/deals/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  move: (id: number, body: { stage: string; index: number }) =>
    apiFetch<import("./types").DealMoveResponse>(`/api/deals/${id}/move`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  timeline: (id: number) =>
    apiFetch<import("./types").TimelineEntry[]>(`/api/deals/${id}/timeline`),
  deletePreview: (id: number) =>
    apiFetch<import("./types").DealDeletePreview>(
      `/api/deals/${id}/delete-preview`,
    ),
  remove: (id: number) =>
    apiFetch<import("./types").DealDeletePreview>(`/api/deals/${id}`, {
      method: "DELETE",
    }),
};

export const activitiesApi = {
  create: (body: import("./types").ActivityInput) =>
    apiFetch<import("./types").Activity>("/api/activities", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (id: number, body: Partial<import("./types").ActivityInput>) =>
    apiFetch<import("./types").Activity>(`/api/activities/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: number) =>
    apiFetch<{ id: number; contact_id: number | null; deal_id: number | null }>(
      `/api/activities/${id}`,
      { method: "DELETE" },
    ),
};

export const dashboardApi = {
  get: () => apiFetch<import("./types").DashboardPayload>("/api/dashboard"),
};

export const metaApi = {
  get: () => apiFetch<import("./types").MetaPayload>("/api/meta"),
};
