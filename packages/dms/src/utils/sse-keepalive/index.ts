const SSE_KEEPALIVE_INTERVAL_MS = 20_000;
const KEEPALIVE_FRAME = ": keepalive\n\n";

/**
 * Writes a comment frame to `writer` every 20 s until the returned timer is
 * cleared. A stream with nothing to say stays under the 300 s body timeout of
 * undici, which the dashboard's dev server relays backend answers through.
 */
export const startKeepalive = (writer: {
  write(streamPart: string): boolean;
}): NodeJS.Timeout =>
  setInterval(() => writer.write(KEEPALIVE_FRAME), SSE_KEEPALIVE_INTERVAL_MS);
