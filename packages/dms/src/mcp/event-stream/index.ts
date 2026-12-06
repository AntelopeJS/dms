import { HTTPResult } from "@antelopejs/interface-api";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import type { McpChannel } from "../channel";

const HTTP_OK = 200;
const HTTP_ACCEPTED = 202;
const EVENT_STREAM = "text/event-stream";

/**
 * How often an open event stream carries a comment while a tool waits, such
 * as for the member's answer to an elicitation, so proxies and clients do not
 * drop a quiet connection.
 */
export const SSE_HEARTBEAT_MS = 20_000;
const HEARTBEAT = ": keep-alive\n\n";
/** The comment that opens a stream, so the client has the response's headers at once and not on the first heartbeat. */
const OPENED = ": open\n\n";

/** Whether a request's `Accept` header takes an event stream. */
export function acceptsEventStream(accept: string | undefined): boolean {
  return (
    accept?.split(",").some((type) => type.trim().startsWith(EVENT_STREAM)) ===
    true
  );
}

function eventOf(message: JsonValue): string {
  return `event: message\ndata: ${JSON.stringify(message)}\n\n`;
}

/** How one message's answer may reach the client. */
export interface StreamOptions {
  canElicit: boolean;
  /** Whether the request accepts an event stream. */
  canStream: boolean;
  showsUserContent: boolean;
  /** Aborted once the request closes. */
  signal: AbortSignal;
  heartbeatMs?: number;
}

interface OpenStream {
  result: HTTPResult;
  write(text: string): void;
  end(): void;
}

function openStream(heartbeatMs: number): OpenStream {
  const result = new HTTPResult(HTTP_OK);
  const writable = result.getWriteStream(EVENT_STREAM, HTTP_OK);
  const heartbeat = setInterval(() => writable.write(HEARTBEAT), heartbeatMs);
  return {
    result,
    write: (text) => writable.write(text),
    end: () => {
      clearInterval(heartbeat);
      writable.end();
    },
  };
}

/**
 * The answer of one message, switched to an event stream when a tool sends
 * the client a request before its result, or opens the stream to keep the
 * request alive while it waits: the stream then carries those requests, a
 * comment every {@link SSE_HEARTBEAT_MS} while the tool waits, then the
 * result, and ends.
 */
export async function streamedAnswer(
  answer: (channel: McpChannel) => Promise<JsonValue | undefined>,
  options: StreamOptions,
): Promise<HTTPResult> {
  let stream: OpenStream | undefined;
  let onOpen: ((result: HTTPResult) => void) | undefined;
  const streamOpened = new Promise<HTTPResult>((resolve) => {
    onOpen = resolve;
  });
  const opened = (): OpenStream => {
    if (stream === undefined) {
      stream = openStream(options.heartbeatMs ?? SSE_HEARTBEAT_MS);
      onOpen?.(stream.result);
    }
    return stream;
  };
  const channel: McpChannel = {
    canElicit: options.canElicit,
    canStream: options.canStream,
    showsUserContent: options.showsUserContent,
    signal: options.signal,
    send(message) {
      opened().write(eventOf(message));
    },
    open() {
      if (stream === undefined) opened().write(OPENED);
    },
  };
  const answering = answer(channel);
  const first = await Promise.race([
    answering.then((value) => ({ value })),
    streamOpened.then((result) => ({ result })),
  ]);
  if ("result" in first) {
    void answering
      .then(
        (value) => {
          if (value !== undefined) stream?.write(eventOf(value));
        },
        () => undefined,
      )
      .finally(() => stream?.end());
    return first.result;
  }
  if (stream !== undefined) {
    if (first.value !== undefined) stream.write(eventOf(first.value));
    stream.end();
    return stream.result;
  }
  return first.value === undefined
    ? new HTTPResult(HTTP_ACCEPTED)
    : new HTTPResult(HTTP_OK, first.value);
}
