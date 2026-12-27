import type { RequestContext } from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import { startKeepalive } from "../utils/sse-keepalive";
import type { RealtimeEvent } from "./broker";
import type { PresenceEntry } from "./presence";

const SSE_CONTENT_TYPE = "text/event-stream";
const SSE_OK_STATUS = 200;

const HEADERS = {
  "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no",
  Connection: "keep-alive",
};

/** What an event of the stream carries, written as JSON. */
export type StreamFrame =
  | RealtimeEvent
  | { topic: string; entries: PresenceEntry[] }
  | { connectionId: string; ts: number }
  | { sessionId: string }
  | { sessionId: string; event: string; data: StreamFrame };

export interface SseStream {
  send: (eventName: string, data: StreamFrame) => void;
  /** Runs `handler` once the stream closes, right away when it already has. */
  onClose: (handler: () => void | Promise<void>) => void;
  /** Runs the close handlers, then ends the response. Never rejects. */
  close: () => Promise<void>;
}

const applyHeaders = (ctx: RequestContext): void => {
  for (const [name, value] of Object.entries(HEADERS)) {
    ctx.response.addHeader(name, value);
  }
};

const runHandlers = async (
  handlers: Array<() => void | Promise<void>>,
): Promise<void> => {
  for (const handler of handlers) {
    try {
      await handler();
    } catch {}
  }
};

export function openSseStream(ctx: RequestContext): SseStream {
  applyHeaders(ctx);
  const writer = ctx.response.getWriteStream(SSE_CONTENT_TYPE, SSE_OK_STATUS);
  const closeHandlers: Array<() => void | Promise<void>> = [];
  let isClosed = false;
  const keepalive = startKeepalive(writer);

  const cleanup = async (): Promise<void> => {
    if (isClosed) return;
    isClosed = true;
    clearInterval(keepalive);
    await runHandlers(closeHandlers);
  };

  ctx.rawRequest.on("close", cleanup);
  if (ctx.rawRequest.socket.destroyed) process.nextTick(cleanup);

  return {
    send: (eventName, data) => {
      if (isClosed) return;
      writer.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    onClose: (handler) => {
      if (isClosed) process.nextTick(runHandlers, [handler]);
      else closeHandlers.push(handler);
    },
    close: async () => {
      try {
        await cleanup();
        writer.end();
      } catch (error) {
        Logging.Warn("Realtime: SSE stream close failed", error);
      }
    },
  };
}
