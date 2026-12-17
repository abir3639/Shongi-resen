import { EventEmitter } from "node:events";
import { getDbClient, parseJsonValue } from "./db";

export interface RealtimeMessage {
  seq: number;
  targetUserId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAtUtc: string;
}

const globalBus = globalThis as unknown as {
  __shongiRealtimeBus?: EventEmitter;
  __shongiLastPruneMs?: number;
};

function getBus(): EventEmitter {
  if (!globalBus.__shongiRealtimeBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(500);
    globalBus.__shongiRealtimeBus = emitter;
  }
  return globalBus.__shongiRealtimeBus;
}

export async function publishRealtimeEvent(
  targetUserIds: string[],
  eventType: string,
  payload: Record<string, unknown> = {}
): Promise<void> {
  const uniqueIds = Array.from(new Set(targetUserIds.filter(Boolean)));
  if (!uniqueIds.length) return;

  const db = await getDbClient();
  const table =
    db.dialect === "postgres" ? "private.realtime_events" : "realtime_events";
  const nowIso = new Date().toISOString();
  const payloadJson = JSON.stringify(payload);
  const bus = getBus();

  for (const userId of uniqueIds) {
    const inserted = await db.queryOne<{ seq: number }>(
      `INSERT INTO ${table} (target_user_id, event_type, payload_json, created_at_utc)
       VALUES (?, ?, ?, ?)
       RETURNING seq`,
      [userId, eventType, payloadJson, nowIso]
    );
    const seq = Number(inserted?.seq ?? 0);
    const msg: RealtimeMessage = {
      seq,
      targetUserId: userId,
      eventType,
      payload,
      createdAtUtc: nowIso,
    };
    bus.emit(`user:${userId}`, msg);
  }

  // Prune events older than 15 minutes at most once per minute
  const nowMs = Date.now();
  if (!globalBus.__shongiLastPruneMs || nowMs - globalBus.__shongiLastPruneMs > 60_000) {
    globalBus.__shongiLastPruneMs = nowMs;
    const cutoff = new Date(nowMs - 15 * 60 * 1000).toISOString();
    await db.execute(`DELETE FROM ${table} WHERE created_at_utc < ?`, [cutoff]);
  }
}

export async function getLatestRealtimeSeq(): Promise<number> {
  const db = await getDbClient();
  const table =
    db.dialect === "postgres" ? "private.realtime_events" : "realtime_events";
  const row = await db.queryOne<{ max_seq: number }>(
    `SELECT COALESCE(MAX(seq), 0) AS max_seq FROM ${table}`
  );
  return Number(row?.max_seq ?? 0);
}

export async function readRealtimeEventsSince(
  userId: string,
  afterSeq: number
): Promise<RealtimeMessage[]> {
  const db = await getDbClient();
  const table =
    db.dialect === "postgres" ? "private.realtime_events" : "realtime_events";
  const rows = await db.queryAll<{
    seq: number;
    target_user_id: string;
    event_type: string;
    payload_json: string;
    created_at_utc: string;
  }>(
    `SELECT seq, target_user_id, event_type, payload_json, created_at_utc
     FROM ${table}
     WHERE target_user_id = ? AND seq > ?
     ORDER BY seq ASC
     LIMIT 100`,
    [userId, afterSeq]
  );

  return rows.map((r) => ({
    seq: Number(r.seq),
    targetUserId: r.target_user_id,
    eventType: r.event_type,
    payload: parseJsonValue<Record<string, unknown>>(r.payload_json, {}),
    createdAtUtc: r.created_at_utc,
  }));
}

export function subscribeUserBus(
  userId: string,
  listener: (msg: RealtimeMessage) => void
): () => void {
  const bus = getBus();
  const channel = `user:${userId}`;
  bus.on(channel, listener);
  return () => {
    bus.off(channel, listener);
  };
}
