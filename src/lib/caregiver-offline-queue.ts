/**
 * Account-scoped, idempotent offline queue for low-risk Caregiver actions ONLY.
 * - NEVER queues emergency SOS as "delivered".
 * - Scoped strictly by userId so switching accounts on the same device NEVER leaks or replays another user's actions.
 * - Rechecks active authenticated userId before replay.
 * - Cleared cleanly on sign-out.
 */

export type QueuedCaregiverActionKind =
  | "thinking_of_you"
  | "notification_read"
  | "task_complete";

export interface QueuedCaregiverAction {
  id: string;
  userId: string;
  idempotencyKey: string;
  kind: QueuedCaregiverActionKind;
  endpoint: string;
  method: "POST" | "PATCH";
  body: Record<string, unknown>;
  label: string;
  createdAtUtc: string;
  attempts: number;
  lastError: string | null;
}

const PREFIX = "shongi_cg_offline_q_v1_";

export function readAccountOfflineQueue(
  userId: string,
  storage?: Pick<Storage, "getItem">
): QueuedCaregiverAction[] {
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store || !userId) return [];
  try {
    const raw = store.getItem(`${PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    // Double-check strict userId match so no cross-account entry can ever surface
    return (parsed as QueuedCaregiverAction[]).filter(
      (item) => item && item.userId === userId
    );
  } catch {
    return [];
  }
}

function writeAccountOfflineQueue(
  userId: string,
  items: QueuedCaregiverAction[],
  storage?: Pick<Storage, "setItem">
): void {
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store || !userId) return;
  try {
    store.setItem(`${PREFIX}${userId}`, JSON.stringify(items));
  } catch {
    // storage quota ignored
  }
}

export function enqueueCaregiverOfflineAction(
  userId: string,
  action: Omit<
    QueuedCaregiverAction,
    "id" | "userId" | "createdAtUtc" | "attempts" | "lastError"
  >,
  storage?: Pick<Storage, "getItem" | "setItem">
): QueuedCaregiverAction {
  const existing = readAccountOfflineQueue(userId, storage);
  const dup = existing.find((e) => e.idempotencyKey === action.idempotencyKey);
  if (dup) return dup;

  const entry: QueuedCaregiverAction = {
    ...action,
    id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId,
    createdAtUtc: new Date().toISOString(),
    attempts: 0,
    lastError: null,
  };
  writeAccountOfflineQueue(userId, [...existing, entry], storage);
  return entry;
}

export function clearCaregiverAccountOfflineData(
  userId?: string,
  storage?: Pick<Storage, "removeItem" | "key" | "length">
): void {
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : null);
  if (!store) return;
  try {
    if (userId) {
      store.removeItem(`${PREFIX}${userId}`);
      return;
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(PREFIX)) keysToRemove.push(k);
    }
    for (const k of keysToRemove) {
      store.removeItem(k);
    }
  } catch {
    // ignore
  }
}

/**
 * Replays queued actions strictly for the currently verified authenticated userId.
 * Drops unauthorized (401/403) actions immediately so revoked permissions never retry endlessly.
 */
export async function replayCaregiverOfflineQueue(input: {
  activeAuthenticatedUserId: string;
  fetchFn?: typeof fetch;
  storage?: Pick<Storage, "getItem" | "setItem">;
}): Promise<{
  replayed: number;
  droppedUnauthorized: number;
  remaining: QueuedCaregiverAction[];
}> {
  const { activeAuthenticatedUserId, storage } = input;
  const doFetch = input.fetchFn ?? fetch;
  const items = readAccountOfflineQueue(activeAuthenticatedUserId, storage);
  if (items.length === 0) {
    return { replayed: 0, droppedUnauthorized: 0, remaining: [] };
  }

  let replayed = 0;
  let droppedUnauthorized = 0;
  const remaining: QueuedCaregiverAction[] = [];

  for (const item of items) {
    // Strict identity re-verification before replay
    if (item.userId !== activeAuthenticatedUserId) {
      droppedUnauthorized++;
      continue;
    }
    try {
      const res = await doFetch(item.endpoint, {
        method: item.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...item.body,
          idempotencyKey: item.idempotencyKey,
        }),
      });
      if (res.ok) {
        replayed++;
      } else if (res.status === 401 || res.status === 403) {
        droppedUnauthorized++;
      } else {
        remaining.push({
          ...item,
          attempts: item.attempts + 1,
          lastError: `HTTP ${res.status}`,
        });
      }
    } catch (e) {
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        lastError: e instanceof Error ? e.message : "Network error",
      });
    }
  }

  writeAccountOfflineQueue(activeAuthenticatedUserId, remaining, storage);
  return { replayed, droppedUnauthorized, remaining };
}
