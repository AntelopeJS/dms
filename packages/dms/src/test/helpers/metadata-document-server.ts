import {
  createServer as createHttpServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { createServer as createHttpsServer } from "node:https";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { REDIRECT_URI } from "./agent-oauth";
import type { SelfSignedCertificate } from "./self-signed-certificate";

const HTTP_OK = 200;
const AddressSchema = z.object({ port: z.number() });

/** Runs an action in `ms` unless the server closed first. */
export type Later = (action: () => void, ms: number) => void;

export type DocumentHandler = (
  request: IncomingMessage,
  response: ServerResponse,
  later: Later,
) => void;

/** A local server standing in for the host of a client's metadata document. */
export interface DocumentServer {
  readonly port: number;
  /** Whether `::1` reaches it too: a host with no IPv6 loopback answers on `127.0.0.1` only. */
  readonly reachableOverIpv6: boolean;
  /** Every request the server received, in order. */
  readonly requests: readonly IncomingMessage[];
  /** `path` on this server, under `host` (`localhost`, `127.0.0.1` or `[::1]`). */
  url(path: string, host?: string): string;
  close(): Promise<void>;
}

function listenOn(server: Server, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, () => {
      server.off("error", reject);
      resolve(AddressSchema.parse(server.address()).port);
    });
  });
}

async function listenOnLoopback(
  server: Server,
): Promise<{ port: number; reachableOverIpv6: boolean }> {
  try {
    return { port: await listenOn(server, "::"), reachableOverIpv6: true };
  } catch {
    return {
      port: await listenOn(server, "127.0.0.1"),
      reachableOverIpv6: false,
    };
  }
}

/**
 * Starts a server on the loopback addresses that hands each request to
 * `handler`: HTTPS with `certificate`, or plain HTTP when none is given.
 */
export async function serveDocuments(
  handler: DocumentHandler,
  certificate?: SelfSignedCertificate,
): Promise<DocumentServer> {
  const requests: IncomingMessage[] = [];
  const timers = new Set<NodeJS.Timeout>();
  const later: Later = (action, ms) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      action();
    }, ms);
    timer.unref();
    timers.add(timer);
  };
  const record = (request: IncomingMessage, response: ServerResponse) => {
    requests.push(request);
    handler(request, response, later);
  };
  const server =
    certificate === undefined
      ? createHttpServer(record)
      : createHttpsServer(
          { cert: certificate.certificate, key: certificate.key },
          record,
        );
  const { port, reachableOverIpv6 } = await listenOnLoopback(server);
  const scheme = certificate === undefined ? "http" : "https";
  return {
    port,
    reachableOverIpv6,
    requests,
    url: (path, host = "localhost") => `${scheme}://${host}:${port}${path}`,
    close: () =>
      new Promise<void>((resolve) => {
        for (const timer of timers) clearTimeout(timer);
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** What a client's metadata document says, every member overridable. */
export function clientDocument(
  clientId: string,
  overrides: Readonly<Record<string, JsonValue>> = {},
) {
  return {
    client_id: clientId,
    client_name: "Document Agent",
    redirect_uris: [REDIRECT_URI],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    ...overrides,
  };
}

/** Answers `200` with `document` as JSON, under `headers`. */
export function respondWith(
  response: ServerResponse,
  document: JsonValue,
  headers: Readonly<Record<string, string>> = {},
): void {
  response.writeHead(HTTP_OK, {
    "Content-Type": "application/json",
    ...headers,
  });
  response.end(JSON.stringify(document));
}

/** The URL a request was made to, as a client would name itself: its `client_id`. */
export function selfUrl(request: IncomingMessage): string {
  return `https://${request.headers.host ?? ""}${request.url ?? ""}`;
}
