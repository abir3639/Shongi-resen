import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type ShongiAppEnv = "development" | "staging" | "production";

const SERVER_URL_OVERRIDE_KEY = "shongi_server_url_override_v1";

interface ExtraConfig {
  shongiEnv?: string;
  apiBaseUrl?: string;
  billingPreviewEnabled?: boolean;
}

function getExtra(): ExtraConfig {
  return (Constants.expoConfig?.extra ?? {}) as ExtraConfig;
}

export function getAppEnv(): ShongiAppEnv {
  const raw = (
    process.env.EXPO_PUBLIC_SHONGI_ENV ||
    getExtra().shongiEnv ||
    "development"
  )
    .trim()
    .toLowerCase();
  if (raw === "production" || raw === "staging") return raw;
  return "development";
}

export function isBillingPreviewEnabled(): boolean {
  return Boolean(getExtra().billingPreviewEnabled === true);
}

let cachedOverrideUrl: string | null = null;
let overrideLoaded = false;

export async function loadServerUrlOverride(): Promise<string | null> {
  if (getAppEnv() === "production") {
    overrideLoaded = true;
    cachedOverrideUrl = null;
    return null;
  }
  try {
    const val = await SecureStore.getItemAsync(SERVER_URL_OVERRIDE_KEY);
    cachedOverrideUrl = val?.trim() || null;
  } catch {
    cachedOverrideUrl = null;
  }
  overrideLoaded = true;
  return cachedOverrideUrl;
}

export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

export function validateServerUrl(
  raw: string,
  env: ShongiAppEnv = getAppEnv()
): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeBaseUrl(raw);
  if (!normalized) {
    return {
      valid: false,
      normalized: "",
      error: "Please enter a backend server URL.",
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      valid: false,
      normalized,
      error: "Enter a valid URL starting with https:// or http://",
    };
  }

  if (env === "production" && parsed.protocol !== "https:") {
    return {
      valid: false,
      normalized,
      error: "Production builds require HTTPS.",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      valid: false,
      normalized,
      error: "Only http:// and https:// URLs are supported.",
    };
  }

  return { valid: true, normalized };
}

export async function setServerUrlOverride(url: string): Promise<string> {
  const env = getAppEnv();
  if (env === "production") {
    throw new Error("Server override is disabled in production builds.");
  }
  const check = validateServerUrl(url, env);
  if (!check.valid) {
    throw new Error(check.error || "Invalid server URL");
  }
  cachedOverrideUrl = check.normalized;
  overrideLoaded = true;
  await SecureStore.setItemAsync(SERVER_URL_OVERRIDE_KEY, check.normalized);
  return check.normalized;
}

export async function clearServerUrlOverride(): Promise<void> {
  cachedOverrideUrl = null;
  overrideLoaded = true;
  await SecureStore.deleteItemAsync(SERVER_URL_OVERRIDE_KEY).catch(
    () => undefined
  );
}

/**
 * Resolves the active Shongi backend API base URL without EVER silently
 * redirecting development or staging builds to production.
 */
export function getApiBaseUrl(): string {
  const env = getAppEnv();
  if (env !== "production" && overrideLoaded && cachedOverrideUrl) {
    return cachedOverrideUrl;
  }

  const configured = normalizeBaseUrl(
    process.env.EXPO_PUBLIC_SHONGI_API_BASE_URL || getExtra().apiBaseUrl || ""
  );
  if (configured) return configured;

  if (env === "production") {
    return "https://shongi.app";
  }

  // Sensible local emulator/simulator default for development/staging when unconfigured
  if (Platform.OS === "android") {
    return "http://10.0.2.2:3000";
  }
  return "http://127.0.0.1:3000";
}

export function isServerExplicitlyConfigured(): boolean {
  const env = getAppEnv();
  if (env === "production") return true;
  if (cachedOverrideUrl) return true;
  const configured = (
    process.env.EXPO_PUBLIC_SHONGI_API_BASE_URL ||
    getExtra().apiBaseUrl ||
    ""
  ).trim();
  return Boolean(configured);
}

export interface ServerHealthCheckResult {
  ok: boolean;
  status: number;
  database: string | null;
  supabaseAuth: boolean;
  latencyMs: number;
  error?: string;
}

export async function testServerConnection(
  baseUrl: string
): Promise<ServerHealthCheckResult> {
  const check = validateServerUrl(baseUrl);
  if (!check.valid) {
    return {
      ok: false,
      status: 0,
      database: null,
      supabaseAuth: false,
      latencyMs: 0,
      error: check.error,
    };
  }
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`${check.normalized}/api/health`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Shongi-Client": "mobile",
      },
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      database?: string;
      supabaseAuth?: boolean;
      error?: string;
    };
    return {
      ok: res.ok && Boolean(data.ok),
      status: res.status,
      database: data.database ?? null,
      supabaseAuth: Boolean(data.supabaseAuth),
      latencyMs,
      error:
        res.ok && data.ok
          ? undefined
          : data.error || `Server responded with status ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      database: null,
      supabaseAuth: false,
      latencyMs: Date.now() - started,
      error:
        err instanceof Error && err.name === "AbortError"
          ? "Connection timed out after 7 seconds. Check Wi-Fi and server address."
          : err instanceof Error
            ? err.message
            : "Could not reach the Shongi server.",
    };
  } finally {
    clearTimeout(timer);
  }
}
