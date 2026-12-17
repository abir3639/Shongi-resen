"use client";

/**
 * Shared single-connection SSE client for a browser tab.
 *
 * Phase 8: previously `store.tsx`, `useTodayHub`, `useMedicinesHub` (mounted once
 * per visible parent) and `useAddaHub` each opened their own EventSource to
 * `/api/realtime/stream`, creating 4-6 concurrent streams per tab (exhausting
 * HTTP/1.1 connection limits and multiplying server DB polls). All hooks now
 * share one reference-counted EventSource per signed-in user and automatically
 * re-open it after an offline -> online transition.
 */

export interface ClientRealtimeEvent {
  type?: string;
  payload?: Record<string, unknown>;
  seq?: number;
  at?: string;
}

interface Subscriber {
  onEvent?: (event: ClientRealtimeEvent) => void;
  onStatusChange?: (connected: boolean, reconnected: boolean) => void;
}

let activeUserId: string | null = null;
let source: EventSource | null = null;
let isConnected = false;
let hadPriorConnection = false;
let lastSeenSeq = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let onlineListenerAttached = false;
const subscribers = new Set<Subscriber>();

function notifyStatus(connected: boolean, reconnected = false) {
  isConnected = connected;
  for (const sub of subscribers) {
    try {
      sub.onStatusChange?.(connected, reconnected);
    } catch {
      // ignore subscriber errors
    }
  }
}

function closeSource() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (source) {
    try {
      source.close();
    } catch {
      // ignore
    }
    source = null;
  }
  isConnected = false;
}

function openSource() {
  if (typeof window === "undefined" || typeof EventSource === "undefined") return;
  if (!activeUserId || subscribers.size === 0) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    notifyStatus(false, false);
    return;
  }
  if (source && source.readyState !== EventSource.CLOSED) return;

  closeSource();
  const url =
    lastSeenSeq > 0
      ? `/api/realtime/stream?since=${encodeURIComponent(String(lastSeenSeq))}`
      : "/api/realtime/stream";

  let es: EventSource;
  try {
    es = new EventSource(url);
  } catch {
    notifyStatus(false, false);
    return;
  }
  source = es;

  es.addEventListener("connected", (ev: Event) => {
    try {
      const data = JSON.parse(String((ev as MessageEvent).data)) as { seq?: number };
      if (typeof data.seq === "number" && data.seq > lastSeenSeq) {
        lastSeenSeq = data.seq;
      }
    } catch {
      // ignore
    }
    const wasReconnect = hadPriorConnection;
    hadPriorConnection = true;
    notifyStatus(true, wasReconnect);
  });

  es.addEventListener("shongi", (ev: Event) => {
    try {
      const parsed = JSON.parse(String((ev as MessageEvent).data)) as ClientRealtimeEvent;
      if (typeof parsed.seq === "number" && parsed.seq > lastSeenSeq) {
        lastSeenSeq = parsed.seq;
      }
      for (const sub of subscribers) {
        try {
          sub.onEvent?.(parsed);
        } catch {
          // ignore subscriber error
        }
      }
    } catch {
      // ignore malformed payload
    }
  });

  es.onerror = () => {
    notifyStatus(false, false);
    // In Chromium, network loss transitions EventSource permanently to CLOSED.
    // Schedule a gentle retry when back online.
    if (es.readyState === EventSource.CLOSED) {
      if (source === es) source = null;
      if (!reconnectTimer && subscribers.size > 0) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          openSource();
        }, 2500);
      }
    }
  };
}

function ensureWindowListeners() {
  if (onlineListenerAttached || typeof window === "undefined") return;
  onlineListenerAttached = true;
  window.addEventListener("online", () => {
    if (activeUserId && subscribers.size > 0) {
      openSource();
    }
  });
  window.addEventListener("offline", () => {
    closeSource();
    notifyStatus(false, false);
  });
}

export function subscribeRealtimeClient(
  userId: string,
  subscriber: Subscriber
): () => void {
  ensureWindowListeners();

  if (activeUserId !== userId) {
    closeSource();
    activeUserId = userId;
    hadPriorConnection = false;
    lastSeenSeq = 0;
  }

  subscribers.add(subscriber);
  if (isConnected) {
    subscriber.onStatusChange?.(true, false);
  } else {
    openSource();
  }

  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) {
      closeSource();
      activeUserId = null;
      hadPriorConnection = false;
      lastSeenSeq = 0;
    }
  };
}
