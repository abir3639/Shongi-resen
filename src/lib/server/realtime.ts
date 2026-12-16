import { EventEmitter } from "node:events";
import { getDb, plainRows } from "./sqlite-db";

export interface RealtimeMessage {
  seq: number;
  targetUserId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAtUtc: string;
}

const globalBus = globalThis as unknown as {
  __shongiRealtimeBus?: EventEmitter;
};

function getBus(): EventEmitter {
  if (!globalBus.__shongiRealtimeBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(500);
    globalBus.__shongiRealtimeBus = emitter;
  }
  return globalBus.__shongiRealtimeBus;
}

export function publishRealtimeEvent(
  targetUserIds: string[],
  eventType: string,
  payload: Record<string, unknown> = {}
) {
  const uniqueIds = Array.from(new Set(targetUserIds.filter(Boolean)));
  if (!uniqueIds.length) return;

  const db = getDb();
  const nowIso = new Date().toISOString();
  const payloadJson = JSON.stringify(payload);
  const bus = getBus();

  const insert = db.prepare(
    `INSERT INTO realtime_events (target_user_id, event_type, payload_json, created_at_utc)
     VALUES (?, ?, ?, ?)`
  );

  for (const userId of uniqueIds) {
    const info = insert.run(userId, eventType, payloadJson, nowIso);
    const seq = Number(info.lastInsertRowid);
    const msg: RealtimeMessage = {
      seq,
      targetUserId: userId,
      eventType,
      payload,
      createdAtUtc: nowIso,
    };
    bus.emit(`user:${userId}`, msg);
  }

  // Prune events older than 15 minutes occasionally
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  db.prepare("DELETE FROM realtime_events WHERE created_at_utc < ?").run(cutoff);
}

export function getLatestRealtimeSeq(): number {
  const db = getDb();
  const row = db
    .prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM realtime_events")
    .get() as { max_seq?: number } | undefined;
  return Number(row?.max_seq ?? 0);
}

export function readRealtimeEventsSince(
  userId: string,
  afterSeq: number
): RealtimeMessage[] {
  const db = getDb();
  const rows = plainRows<{
    seq: number;
    target_user_id: string;
    event_type: string;
    payload_json: string;
    created_at_utc: string;
  }>(
    db
      .prepare(
        `SELECT seq, target_user_id, event_type, payload_json, created_at_utc
         FROM realtime_events
         WHERE target_user_id = ? AND seq > ?
         ORDER BY seq ASC
         LIMIT 100`
      )
      .all(userId, afterSeq)
  );

  return rows.map((r) => ({
    seq: Number(r.seq),
    targetUserId: r.target_user_id,
    eventType: r.event_type,
    payload: JSON.parse(r.payload_json) as Record<string, unknown>,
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
