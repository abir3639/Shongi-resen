import * as Crypto from "expo-crypto";
import { getApiBaseUrl } from "./config";
import {
  clearSecureSession,
  readSecureSession,
  writeSecureSession,
  type StoredMobileSession,
} from "./secure-session";
import type { AuthProfile, MobileSessionPayload } from "@shongi/shared";

export class ShongiApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  isNetworkError: boolean;

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    details?: unknown,
    isNetworkError = false
  ) {
    super(message);
    this.name = "ShongiApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.isNetworkError = isNetworkError;
  }
}

type SessionInvalidListener = () => void;
const sessionInvalidListeners = new Set<SessionInvalidListener>();

export function onSessionInvalidated(
  listener: SessionInvalidListener
): () => void {
  sessionInvalidListeners.add(listener);
  return () => {
    sessionInvalidListeners.delete(listener);
  };
}

function notifySessionInvalidated() {
  for (const fn of sessionInvalidListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

let activeSessionCache: StoredMobileSession | null = null;
let refreshInFlight: Promise<StoredMobileSession | null> | null = null;

export function setInMemorySession(session: StoredMobileSession | null) {
  activeSessionCache = session;
}

export function getInMemorySession(): StoredMobileSession | null {
  return activeSessionCache;
}

export async function getActiveSession(): Promise<StoredMobileSession | null> {
  if (activeSessionCache) return activeSessionCache;
  activeSessionCache = await readSecureSession();
  return activeSessionCache;
}

async function performSingleFlightRefresh(): Promise<StoredMobileSession | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const current = await getActiveSession();
    if (!current) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/mobile/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Shongi-Client": "mobile",
          "X-Request-Id": Crypto.randomUUID(),
          Authorization: `Bearer ${current.accessToken}`,
        },
        body: JSON.stringify({
          refreshToken: current.refreshToken ?? undefined,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          activeSessionCache = null;
          await clearSecureSession();
          notifySessionInvalidated();
        }
        return null;
      }

      const data = (await res.json()) as {
        profile?: AuthProfile;
        mobileSession?: MobileSessionPayload;
      };
      if (!data.mobileSession?.accessToken || !data.profile) {
        return null;
      }

      const updated: StoredMobileSession = {
        ...data.mobileSession,
        userId: data.profile.id,
        role: data.profile.role,
        email: data.profile.email,
      };
      activeSessionCache = updated;
      await writeSecureSession(updated);
      return updated;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
  skipAuth?: boolean;
  retries?: number;
  headers?: Record<string, string>;
}

/**
 * Typed Shongi API client:
 * - Always sends Authorization: Bearer <token> (never tokens in query strings)
 * - Always sets X-Shongi-Client: mobile and unique X-Request-Id
 * - Bounded retry on idempotent GET network failures
 * - Single-flight 401 token refresh with automatic sign-out on revocation
 * - Explicit timeout via AbortController
 */
export async function shongiApi<T = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const method = options.method ?? "GET";
  const timeoutMs = options.timeoutMs ?? 15000;
  const maxRetries =
    typeof options.retries === "number"
      ? options.retries
      : method === "GET"
        ? 1
        : 0;

  let attempt = 0;
  let refreshedOnce = false;

  while (true) {
    attempt += 1;
    const session = options.skipAuth ? null : await getActiveSession();
    const requestId = Crypto.randomUUID();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timer);
        throw new ShongiApiError("Request cancelled", 0, "ABORTED", undefined, false);
      }
      options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Shongi-Client": "mobile",
      "X-Request-Id": requestId,
      ...(options.headers ?? {}),
    };
    if (session?.accessToken && !options.skipAuth) {
      headers.Authorization = `Bearer ${session.accessToken}`;
    }
    let payloadBody: string | undefined;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      payloadBody = JSON.stringify(options.body);
    }

    const url = path.startsWith("http") ? path : `${getApiBaseUrl()}${path}`;

    try {
      const res = await fetch(url, {
        method,
        headers,
        body: payloadBody,
        signal: controller.signal,
      });

      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onExternalAbort);

      if (res.status === 401 && !options.skipAuth && !refreshedOnce) {
        refreshedOnce = true;
        const rotated = await performSingleFlightRefresh();
        if (rotated) {
          continue;
        }
        throw new ShongiApiError(
          "Your session expired. Please sign in again.",
          401,
          "UNAUTHORIZED"
        );
      }

      const text = await res.text();
      let parsed: Record<string, unknown> = {};
      if (text) {
        try {
          parsed = JSON.parse(text) as Record<string, unknown>;
        } catch {
          parsed = { raw: text };
        }
      }

      if (!res.ok) {
        const errMsg =
          (typeof parsed.error === "string" && parsed.error) ||
          (typeof parsed.message === "string" && parsed.message) ||
          `Request failed (${res.status})`;
        const errCode =
          (typeof parsed.code === "string" && parsed.code) ||
          `HTTP_${res.status}`;
        throw new ShongiApiError(errMsg, res.status, errCode, parsed, false);
      }

      return parsed as T;
    } catch (err) {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onExternalAbort);

      if (err instanceof ShongiApiError) {
        throw err;
      }

      const isAbort =
        err instanceof Error &&
        (err.name === "AbortError" || err.message.includes("aborted"));

      if (options.signal?.aborted) {
        throw new ShongiApiError("Request cancelled", 0, "ABORTED", undefined, false);
      }

      if (attempt <= maxRetries) {
        await new Promise((r) => setTimeout(r, 350 * attempt));
        continue;
      }

      throw new ShongiApiError(
        isAbort
          ? "Request timed out. Please check your internet connection."
          : err instanceof Error
            ? err.message
            : "Network request failed. Please try again.",
        0,
        isAbort ? "TIMEOUT" : "NETWORK_ERROR",
        undefined,
        true
      );
    }
  }
}

/**
 * Prevents stale Caregiver parent-switching responses from overwriting the
 * currently selected parent's view by cancelling prior in-flight requests and
 * assigning monotonic request tokens per scope.
 */
export class PerParentRequestManager {
  private controllers = new Map<string, AbortController>();
  private tokens = new Map<string, number>();

  begin(scopeKey: string): { signal: AbortSignal; token: number } {
    const prev = this.controllers.get(scopeKey);
    if (prev) {
      prev.abort();
    }
    const controller = new AbortController();
    const nextToken = (this.tokens.get(scopeKey) ?? 0) + 1;
    this.controllers.set(scopeKey, controller);
    this.tokens.set(scopeKey, nextToken);
    return { signal: controller.signal, token: nextToken };
  }

  isCurrent(scopeKey: string, token: number): boolean {
    return this.tokens.get(scopeKey) === token;
  }

  abortAll(): void {
    for (const c of this.controllers.values()) {
      c.abort();
    }
    this.controllers.clear();
  }
}
