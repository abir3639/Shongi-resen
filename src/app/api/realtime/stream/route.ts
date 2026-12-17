import { requireServerSession } from "@/lib/server/auth";
import {
  getLatestRealtimeSeq,
  readRealtimeEventsSince,
  subscribeUserBus,
} from "@/lib/server/realtime";

export async function GET(request: Request) {
  let user;
  try {
    user = await requireServerSession();
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  const encoder = new TextEncoder();
  const url = new URL(request.url);
  const resumeRaw =
    request.headers.get("last-event-id") || url.searchParams.get("since") || "";
  const resumeSeq = Number.parseInt(resumeRaw, 10);
  const latestSeq = await getLatestRealtimeSeq();
  let lastSeq =
    Number.isFinite(resumeSeq) && resumeSeq > 0 && resumeSeq <= latestSeq
      ? resumeSeq
      : latestSeq;

  let closed = false;
  let polling = false;
  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      let pollId: ReturnType<typeof setInterval> | null = null;
      let pingId: ReturnType<typeof setInterval> | null = null;
      let unsub: (() => void) | null = null;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (pollId) {
          clearInterval(pollId);
          pollId = null;
        }
        if (pingId) {
          clearInterval(pingId);
          pingId = null;
        }
        if (unsub) {
          unsub();
          unsub = null;
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      cleanupFn = cleanup;

      const sendEvent = (eventName: string, data: unknown, id?: number) => {
        if (closed) return;
        try {
          const idLine = typeof id === "number" && id > 0 ? `id: ${id}\n` : "";
          controller.enqueue(
            encoder.encode(
              `${idLine}event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`
            )
          );
        } catch {
          cleanup();
        }
      };

      sendEvent("connected", { userId: user.id, seq: lastSeq }, lastSeq);

      const flushMissed = () => {
        if (closed || polling) return;
        polling = true;
        readRealtimeEventsSince(user.id, lastSeq)
          .then((missed) => {
            if (closed) return;
            for (const msg of missed) {
              if (msg.seq > lastSeq) lastSeq = msg.seq;
              sendEvent(
                "shongi",
                {
                  type: msg.eventType,
                  payload: msg.payload,
                  seq: msg.seq,
                  at: msg.createdAtUtc,
                },
                msg.seq
              );
            }
          })
          .catch(() => {
            // Transient poll errors retry on next tick
          })
          .finally(() => {
            polling = false;
          });
      };

      // Replay any missed events immediately when resuming from Last-Event-ID / ?since=
      if (lastSeq < latestSeq) {
        flushMissed();
      }

      unsub = subscribeUserBus(user.id, (msg) => {
        if (msg.seq > lastSeq) {
          lastSeq = msg.seq;
        }
        sendEvent(
          "shongi",
          {
            type: msg.eventType,
            payload: msg.payload,
            seq: msg.seq,
            at: msg.createdAtUtc,
          },
          msg.seq
        );
      });

      // Cross-worker DB cursor poll (same-worker events arrive in 0ms via subscribeUserBus)
      pollId = setInterval(flushMissed, 2000);

      pingId = setInterval(() => {
        if (closed) return;
        sendEvent("ping", { t: Date.now() });
      }, 15000);

      request.signal.addEventListener("abort", cleanup, { once: true });
    },
    cancel() {
      cleanupFn?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
