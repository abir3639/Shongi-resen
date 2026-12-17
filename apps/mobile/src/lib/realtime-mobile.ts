import { AppState, type AppStateStatus } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { getApiBaseUrl } from "./config";
import { getActiveSession } from "./api-client";

export interface RealtimeMessage {
  type: string;
  payload: Record<string, unknown>;
  seq: number;
  at: string;
}

export type RealtimeTransportState =
  | "connecting"
  | "sse"
  | "polling"
  | "offline"
  | "disconnected";

type MessageListener = (msg: RealtimeMessage) => void;
type StateListener = (state: RealtimeTransportState) => void;
type CatchUpListener = () => void;

/**
 * Single shared authenticated realtime client for the mobile app.
 * Uses XMLHttpRequest incremental SSE parsing with Authorization: Bearer and
 * Last-Event-ID headers (NEVER passes auth tokens in URL query strings).
 * Cleanly pauses when app backgrounds, resumes with immediate catch-up on
 * foreground or reconnect, and degrades to bounded polling if SSE is dropped.
 */
class ShongiMobileRealtimeClient {
  private xhr: XMLHttpRequest | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
  private appStateSub: { remove: () => void } | null = null;
  private netInfoUnsub: (() => void) | null = null;

  private lastSeq = 0;
  private running = false;
  private isOnline = true;
  private isForeground = true;
  private backoffMs = 1500;
  private state: RealtimeTransportState = "disconnected";

  private messageListeners = new Set<MessageListener>();
  private stateListeners = new Set<StateListener>();
  private catchUpListeners = new Set<CatchUpListener>();

  getState(): RealtimeTransportState {
    return this.state;
  }

  getLastSeq(): number {
    return this.lastSeq;
  }

  subscribe(listener: MessageListener): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onStateChange(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  onCatchUp(listener: CatchUpListener): () => void {
    this.catchUpListeners.add(listener);
    return () => {
      this.catchUpListeners.delete(listener);
    };
  }

  private setState(next: RealtimeTransportState) {
    if (this.state === next) return;
    this.state = next;
    for (const fn of this.stateListeners) {
      try {
        fn(next);
      } catch {
        // ignore
      }
    }
  }

  private emitMessage(msg: RealtimeMessage) {
    if (msg.seq > this.lastSeq) {
      this.lastSeq = msg.seq;
    }
    for (const fn of this.messageListeners) {
      try {
        fn(msg);
      } catch {
        // ignore
      }
    }
  }

  private triggerCatchUp() {
    for (const fn of this.catchUpListeners) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  }

  start() {
    if (this.running) return;
    this.running = true;

    this.appStateSub = AppState.addEventListener(
      "change",
      (nextState: AppStateStatus) => {
        const nowFg = nextState === "active";
        if (nowFg && !this.isForeground) {
          this.isForeground = true;
          this.backoffMs = 1500;
          this.triggerCatchUp();
          this.connectSse();
        } else if (!nowFg && this.isForeground) {
          this.isForeground = false;
          this.closeSseOnly();
          this.stopFallbackPoll();
        }
      }
    );

    this.netInfoUnsub = NetInfo.addEventListener((net) => {
      const online = Boolean(
        net.isConnected && net.isInternetReachable !== false
      );
      const wasOffline = !this.isOnline;
      this.isOnline = online;
      if (!online) {
        this.closeSseOnly();
        this.stopFallbackPoll();
        this.setState("offline");
      } else if (wasOffline && this.running && this.isForeground) {
        this.backoffMs = 1500;
        this.triggerCatchUp();
        this.connectSse();
      }
    });

    this.connectSse();
  }

  stop() {
    this.running = false;
    this.closeSseOnly();
    this.stopFallbackPoll();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.appStateSub?.remove();
    this.appStateSub = null;
    this.netInfoUnsub?.();
    this.netInfoUnsub = null;
    this.lastSeq = 0;
    this.setState("disconnected");
  }

  private closeSseOnly() {
    if (this.xhr) {
      try {
        this.xhr.abort();
      } catch {
        // ignore
      }
      this.xhr = null;
    }
  }

  private startFallbackPoll() {
    if (this.fallbackPollTimer || !this.running || !this.isForeground) return;
    this.setState("polling");
    this.fallbackPollTimer = setInterval(() => {
      if (this.running && this.isForeground && this.isOnline) {
        this.triggerCatchUp();
      }
    }, 15000);
  }

  private stopFallbackPoll() {
    if (this.fallbackPollTimer) {
      clearInterval(this.fallbackPollTimer);
      this.fallbackPollTimer = null;
    }
  }

  private scheduleReconnect() {
    if (!this.running || !this.isForeground || !this.isOnline) return;
    if (this.reconnectTimer) return;
    this.startFallbackPoll();
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, 30000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connectSse();
    }, delay);
  }

  private async connectSse() {
    if (!this.running || !this.isForeground || !this.isOnline) return;
    const session = await getActiveSession();
    if (!session?.accessToken) {
      this.setState("disconnected");
      return;
    }

    this.closeSseOnly();
    if (typeof XMLHttpRequest === "undefined") {
      this.startFallbackPoll();
      return;
    }

    this.setState("connecting");
    const xhr = new XMLHttpRequest();
    this.xhr = xhr;
    let processedLength = 0;
    let buffer = "";

    const url = `${getApiBaseUrl()}/api/realtime/stream`;
    xhr.open("GET", url, true);
    xhr.setRequestHeader("Accept", "text/event-stream");
    xhr.setRequestHeader("Authorization", `Bearer ${session.accessToken}`);
    xhr.setRequestHeader("X-Shongi-Client", "mobile");
    if (this.lastSeq > 0) {
      xhr.setRequestHeader("Last-Event-ID", String(this.lastSeq));
    }

    const parseChunk = () => {
      const fullText = xhr.responseText || "";
      if (fullText.length <= processedLength) return;
      buffer += fullText.slice(processedLength);
      processedLength = fullText.length;

      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        let eventName = "message";
        let idVal = 0;
        const dataLines: string[] = [];
        for (const rawLine of frame.split("\n")) {
          const line = rawLine.trim();
          if (!line || line.startsWith(":")) continue;
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("id:")) {
            const parsedId = Number.parseInt(line.slice(3).trim(), 10);
            if (Number.isFinite(parsedId) && parsedId > 0) idVal = parsedId;
          } else if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length === 0) continue;
        try {
          const parsed = JSON.parse(dataLines.join("\n")) as Record<
            string,
            unknown
          >;
          if (eventName === "connected") {
            const seq =
              typeof parsed.seq === "number" ? parsed.seq : idVal || this.lastSeq;
            if (seq > this.lastSeq) this.lastSeq = seq;
            this.backoffMs = 1500;
            this.stopFallbackPoll();
            this.setState("sse");
          } else if (eventName === "shongi") {
            const seq =
              typeof parsed.seq === "number" ? parsed.seq : idVal || this.lastSeq;
            this.emitMessage({
              type: String(parsed.type ?? "update"),
              payload:
                (parsed.payload as Record<string, unknown> | undefined) ?? {},
              seq,
              at: String(parsed.at ?? new Date().toISOString()),
            });
          }
        } catch {
          // ignore malformed SSE frame
        }
      }
    };

    xhr.onreadystatechange = () => {
      if (this.xhr !== xhr) return;
      if (xhr.readyState === 3) {
        parseChunk();
      } else if (xhr.readyState === 4) {
        parseChunk();
        if (xhr.status === 401 || xhr.status === 403) {
          this.setState("disconnected");
          return;
        }
        this.scheduleReconnect();
      }
    };

    xhr.onerror = () => {
      if (this.xhr !== xhr) return;
      this.scheduleReconnect();
    };

    try {
      xhr.send();
    } catch {
      this.scheduleReconnect();
    }
  }
}

export const mobileRealtime = new ShongiMobileRealtimeClient();
