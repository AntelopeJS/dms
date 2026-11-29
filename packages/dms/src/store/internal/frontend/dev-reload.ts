import type { PassThrough } from "node:stream";
import { Controller, Get, WriteStream } from "@antelopejs/interface-api";
import { startKeepalive } from "../../../utils/sse-keepalive";

const BROADCAST_DEBOUNCE_MS = 250;
const SSE_CONTENT_TYPE = "text/event-stream";
const SSE_RECONNECT_HINT_MS = 500;
const SSE_HELLO_PAYLOAD = `retry: ${SSE_RECONNECT_HINT_MS}\n: connected\n\n`;
const PRODUCTION_ENV = "production";

/** The topic a realtime user stream carries the reload signal under. */
export const DEV_RELOAD_TOPIC = "dms:dev-reload";

type SlugProvider = () => string[];
type ReloadType = "resync" | "error";
type DevReloadListener = (type: ReloadType) => void;

const clients = new Set<PassThrough>();
const listeners = new Set<DevReloadListener>();
let broadcastTimer: NodeJS.Timeout | null = null;
let slugProvider: SlugProvider = () => [];

const isProduction = () => process.env.NODE_ENV === PRODUCTION_ENV;

/** Whether this backend signals its reloads: everywhere but in production. */
export const isDevReloadEnabled = (): boolean => !isProduction();

/**
 * Hands each reload signal to `listener`, as a reload stream receives it: a
 * realtime user stream carries it to its tab, which then holds one stream to
 * the backend instead of two. Returns what stops it; nothing is signalled in
 * production.
 */
export function addDevReloadListener(listener: DevReloadListener): () => void {
  if (isProduction()) return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setSlugProvider(provider: SlugProvider): void {
  slugProvider = provider;
}

function formatSseMessage(type: ReloadType): string {
  return `event: reload\ndata: {"type":"${type}"}\n\n`;
}

function writeToClient(stream: PassThrough, payload: string): void {
  try {
    stream.write(payload);
  } catch {
    clients.delete(stream);
  }
}

function runBroadcast(): void {
  broadcastTimer = null;
  if (clients.size === 0 && listeners.size === 0) return;

  const type: ReloadType = slugProvider().length === 0 ? "error" : "resync";
  const payload = formatSseMessage(type);
  for (const stream of clients) {
    writeToClient(stream, payload);
  }
  for (const listener of listeners) {
    try {
      listener(type);
    } catch {
      listeners.delete(listener);
    }
  }
}

export function scheduleBroadcast(): void {
  if (isProduction()) return;
  if (broadcastTimer) clearTimeout(broadcastTimer);
  broadcastTimer = setTimeout(runBroadcast, BROADCAST_DEBOUNCE_MS);
}

/** Drops a debounced broadcast that would otherwise fire after teardown. */
export function cancelScheduledBroadcast(): void {
  if (!broadcastTimer) return;
  clearTimeout(broadcastTimer);
  broadcastTimer = null;
}

/**
 * Ends every open reload stream. A browser tab holds its stream open for as
 * long as it lives, so a module that stops without ending them keeps the HTTP
 * server waiting on those connections until the core's stop timeout runs out.
 * Ended cleanly, the browser's EventSource retries on its own and reconnects
 * once the backend is back.
 */
export function closeDevReloadStreams(): void {
  cancelScheduledBroadcast();
  const streams = [...clients];
  clients.clear();
  for (const stream of streams) {
    stream.end();
  }
}

function registerClient(stream: PassThrough): void {
  clients.add(stream);
  writeToClient(stream, SSE_HELLO_PAYLOAD);
}

function removeClient(stream: PassThrough): void {
  clients.delete(stream);
}

/** Mounts `GET /dms/dev`, the reload stream. Only called in development, so a production backend answers 404 there. */
export function registerDevReloadRoute() {
  class DevReloadController extends Controller("/dms/dev") {
    @Get()
    reload(@WriteStream(SSE_CONTENT_TYPE) out: PassThrough) {
      registerClient(out);
      const keepalive = startKeepalive(out);
      out.once("finish", () => clearInterval(keepalive));
      out.on("close", () => {
        clearInterval(keepalive);
        removeClient(out);
      });
      out.on("error", () => removeClient(out));
    }
  }
  return DevReloadController;
}
