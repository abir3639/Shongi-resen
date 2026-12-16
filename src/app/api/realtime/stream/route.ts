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
  let lastSeq = getLatestRealtimeSeq();
  let closed = false;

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

      // Poll DB cursor every 800ms so events emitted across separate Next.js route workers still deliver immediately
      const pollId = setInterval(() => {
        if (closed) return;
        const missed = readRealtimeEventsSince(user.id, lastSeq);
        for (const msg of missed) {
          if (msg.seq > lastSeq) lastSeq = msg.seq;
          sendEvent("shongi", {
            type: msg.eventType,
            payload: msg.payload,
            seq: msg.seq,
            at: msg.createdAtUtc,
          });
        }
      }, 800);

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
