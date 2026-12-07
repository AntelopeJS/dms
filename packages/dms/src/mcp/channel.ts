import type { JsonValue } from "@antelopejs/interface-dms/json";

/**
 * The way back to the client while a tool call runs: a tool that needs to
 * ask the client something switches the call's answer to a server-sent event
 * stream and sends JSON-RPC requests on it, ahead of its result.
 */
export interface McpChannel {
  /**
   * Whether the client declared the `elicitation` capability, at its
   * session's `initialize` or in the request's `mcp-client-capabilities`
   * header, and the request accepts an event stream.
   */
  canElicit: boolean;
  /**
   * Whether the request accepts an event stream, so a call can keep it open
   * with the stream's heartbeat while it waits for something other than the
   * client.
   */
  canStream: boolean;
  /**
   * Whether the request declared `user-content` in its
   * `mcp-client-capabilities` header, meaning the client shows the user each
   * content block annotated `audience: ["user"]` and keeps it from its model.
   */
  showsUserContent: boolean;
  /** Aborted once the request closes, answered or not: a call waiting on the client stops waiting. */
  signal: AbortSignal;
  /** Sends one JSON-RPC message ahead of the call's result, opening the stream on the first. */
  send(message: JsonValue): void;
  /** Switches the call's answer to the event stream now, with no message: the stream's heartbeat keeps the request alive while the call waits. */
  open(): void;
}
