import { authClient } from "./auth-client";
import { translate } from "./i18n";

const baseURL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

let activeOrgId: string | null = null;
/** Acting business, sent as X-Organization-Id on every /v1 call. */
export const setActiveOrg = (id: string | null) => {
  activeOrgId = id;
};

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined | null>; timeoutMs?: number } = {},
): Promise<T> {
  const qs = init.query
    ? Object.entries(init.query)
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join("&")
    : "";
  const cookie = await authClient.getCookie();
  // FormData (file uploads): fetch sets the multipart Content-Type with its boundary itself.
  const isForm = init.body instanceof FormData;
  const controller = init.timeoutMs ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), init.timeoutMs) : null;
  let res: Response;
  try {
    res = await fetch(`${baseURL}${path}${qs ? `?${qs}` : ""}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      // The session cookie comes from SecureStore (set below); keep iOS/Android cookie jars out of it.
      credentials: "omit",
      headers: {
        Accept: "application/json",
        ...(init.body && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...(activeOrgId ? { "X-Organization-Id": activeOrgId } : {}),
      },
      body: isForm ? (init.body as FormData) : init.body ? JSON.stringify(init.body) : undefined,
      signal: controller?.signal,
    });
  } catch (cause) {
    if (controller?.signal.aborted) throw new ApiError(408, "TIMEOUT", translate("errors.requestTimedOut"));
    throw cause;
  } finally {
    if (timer) clearTimeout(timer);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(res.status, e?.code ?? "HTTP_" + res.status, e?.message ?? translate("errors.apiFallback"));
  }
  return data as T;
}
