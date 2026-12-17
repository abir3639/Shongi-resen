import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import type { MobileSessionPayload, UserRole } from "@shongi/shared";

const SESSION_KEY = "shongi_mobile_session_v1";
const INSTALL_ID_KEY = "shongi_mobile_installation_id_v1";

export interface StoredMobileSession extends MobileSessionPayload {
  userId: string;
  role: UserRole;
  email: string;
}

export async function getOrCreateInstallationId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(INSTALL_ID_KEY).catch(
    () => null
  );
  if (existing && existing.length >= 12) {
    return existing;
  }
  const fresh = `shongi-${Crypto.randomUUID()}`;
  await SecureStore.setItemAsync(INSTALL_ID_KEY, fresh).catch(() => undefined);
  return fresh;
}

export async function readSecureSession(): Promise<StoredMobileSession | null> {
  try {
    const raw = await SecureStore.getItemAsync(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredMobileSession>;
    if (
      !parsed.accessToken ||
      !parsed.userId ||
      (parsed.role !== "guardian" && parsed.role !== "caregiver")
    ) {
      return null;
    }
    return {
      provider: parsed.provider === "supabase" ? "supabase" : "local",
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? null,
      expiresAt: parsed.expiresAt ?? new Date(Date.now() + 86400_000).toISOString(),
      userId: parsed.userId,
      role: parsed.role,
      email: parsed.email ?? "",
    };
  } catch {
    return null;
  }
}

export async function writeSecureSession(
  session: StoredMobileSession
): Promise<void> {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

export async function clearSecureSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY).catch(() => undefined);
}
