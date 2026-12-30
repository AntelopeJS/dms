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
export interface StreamOptions extends Omit<McpChannel, "send" | "open"> {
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
export function streamedAnswer(
  answer: (channel: McpChannel) => Promise<JsonValue | undefined>,
  options: StreamOptions,
): Promise<HTTPResult> {
  return new Promise((resolve, reject) => {
    let stream: OpenStream | undefined;
    const opened = (): OpenStream => {
      if (stream === undefined) {
        stream = openStream(options.heartbeatMs ?? SSE_HEARTBEAT_MS);
        resolve(stream.result);
      }
      return stream;
    };
    const channel: McpChannel = {
      ...options,
      send(message) {
        opened().write(eventOf(message));
      },
      open() {
        if (stream === undefined) opened().write(OPENED);
      },
    };
    answer(channel).then(
      (value) => {
        if (stream !== undefined) {
          if (value !== undefined) stream.write(eventOf(value));
          stream.end();
          return;
        }
        resolve(
          value === undefined
            ? new HTTPResult(HTTP_ACCEPTED)
            : new HTTPResult(HTTP_OK, value),
        );
      },
      (error: unknown) => {
        if (stream !== undefined) stream.end();
        else reject(error);
      },
    );
  });
}
