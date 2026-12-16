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
  let lastSeq = await getLatestRealtimeSeq();
  let closed = false;
  let polling = false;

  const stream = new ReadableStream({
    start(controller) {
      const sendEvent = (eventName: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(
              `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`
            )
          );
        } catch {
          closed = true;
        }
      };

      sendEvent("connected", { userId: user.id, seq: lastSeq });

      const unsub = subscribeUserBus(user.id, (msg) => {
        if (msg.seq > lastSeq) {
          lastSeq = msg.seq;
        }
        sendEvent("shongi", {
          type: msg.eventType,
          payload: msg.payload,
          seq: msg.seq,
          at: msg.createdAtUtc,
        });
      });

      // Poll DB cursor every 1000ms so events emitted across separate serverless workers still deliver promptly
      const pollId = setInterval(() => {
        if (closed || polling) return;
        polling = true;
        readRealtimeEventsSince(user.id, lastSeq)
          .then((missed) => {
            if (closed) return;
            for (const msg of missed) {
              if (msg.seq > lastSeq) lastSeq = msg.seq;
              sendEvent("shongi", {
                type: msg.eventType,
                payload: msg.payload,
                seq: msg.seq,
                at: msg.createdAtUtc,
              });
            }
          })
          .catch(() => {
            // Transient poll errors are safely retried on next tick
          })
          .finally(() => {
            polling = false;
          });
      }, 1000);

      const pingId = setInterval(() => {
        if (closed) return;
        sendEvent("ping", { t: Date.now() });
      }, 15000);

      request.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(pollId);
        clearInterval(pingId);
        unsub();
        try {
          controller.close();
        } catch {
          // ignore
        }
      });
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
