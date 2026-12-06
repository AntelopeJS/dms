import {
  type LookupAddress,
  type LookupOptions,
  lookup as resolveName,
} from "node:dns";
import { get } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { isLoopbackAddress, isPublicAddress } from "./public-address";

const HTTP_OK = 200;
const MS_PER_SECOND = 1000;
const MS_PER_HOUR = 60 * 60 * MS_PER_SECOND;
/** How much of a document is read (CIMD §10.11 recommends 5 KB). */
const MAX_DOCUMENT_BYTES = 5 * 1024;
/** The one deadline for DNS, the connection, TLS, the headers and the body. */
const FETCH_TIMEOUT_MS = 5 * MS_PER_SECOND;
/** The longest a stored document stays fresh, whatever its `Cache-Control` says. */
export const MAX_FRESH_MS = 24 * MS_PER_HOUR;
/** How long a document stays fresh when its response names no lifetime. */
export const DEFAULT_FRESH_MS = MS_PER_HOUR;
const MAX_AGE = /^max-age=(\d+)$/;

/** A fetched metadata document's body and how long it may be reused before the next fetch. */
export interface FetchedDocument {
  body: string;
  freshForMs: number;
}

/** Answers every address of a host name to `done`, as `dns.lookup` with `all` does. */
export type Resolve = (
  hostname: string,
  options: LookupOptions,
  done: (error: Error | null, addresses: LookupAddress[]) => void,
) => void;

/** What a spec may change about the fetch; production changes none of it. */
export interface MetadataDocumentFetchOverrides {
  /** PEM certificates trusted in place of the system's roots. */
  ca?: string;
  /** Lets `127.0.0.0/8` and `::1` pass the address policy (CIMD §10.7 allows it in development and test only). */
  allowLoopback?: boolean;
  timeoutMs?: number;
  /** Resolves host names in place of the system's resolver. */
  resolve?: Resolve;
}

let overrides: MetadataDocumentFetchOverrides = {};

/**
 * The most host name lookups of documents in flight at once. A lookup holds
 * one of the 4 threads of libuv's pool until the resolver answers, past the
 * fetch's deadline, so a name server that never answers could otherwise stall
 * every file, crypto and DNS call of the process.
 */
const MAX_PENDING_LOOKUPS = 2;
let pendingLookups = 0;

/**
 * Changes what the metadata document fetch trusts and how long it waits, for
 * specs; with no argument, the production fetch again.
 * @internal
 */
export function setMetadataDocumentFetchForTests(
  next: MetadataDocumentFetchOverrides = {},
): void {
  overrides = next;
}

function mayConnectTo(address: string): boolean {
  return (
    isPublicAddress(address) ||
    (overrides.allowLoopback === true && isLoopbackAddress(address))
  );
}

const systemResolve: Resolve = (hostname, options, done) => {
  resolveName(hostname, { ...options, all: true }, done);
};

/**
 * Resolves a host name and refuses it when any address it resolves to is
 * outside the policy, so the socket connects only to vetted addresses and a
 * DNS answer that changes between a check and the connection cannot matter.
 * Refuses at once while {@link MAX_PENDING_LOOKUPS} lookups are in flight.
 */
const vettedLookup: LookupFunction = (hostname, options, callback) => {
  if (pendingLookups >= MAX_PENDING_LOOKUPS) {
    callback(new Error("Too many metadata document lookups in flight"), []);
    return;
  }
  pendingLookups += 1;
  (overrides.resolve ?? systemResolve)(
    hostname,
    options,
    (error, addresses) => {
      pendingLookups -= 1;
      if (error) {
        callback(error, []);
        return;
      }
      const [first] = addresses;
      if (
        first === undefined ||
        addresses.some(({ address }) => !mayConnectTo(address))
      ) {
        callback(
          new Error(`${hostname} resolves outside the public addresses`),
          [],
        );
        return;
      }
      if (options.all) {
        callback(null, addresses);
        return;
      }
      callback(null, first.address, first.family);
    },
  );
};

function addressOfLiteral(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "");
}

/**
 * How long a response may be reused (CIMD §6.2): not at all for `no-store` or
 * `no-cache`, `max-age` capped at {@link MAX_FRESH_MS}, and
 * {@link DEFAULT_FRESH_MS} when it names none. `Expires` is ignored.
 */
export function freshForMs(cacheControl: string | undefined): number {
  const directives = (cacheControl ?? "")
    .split(",")
    .map((directive) => directive.trim().toLowerCase());
  if (directives.includes("no-store") || directives.includes("no-cache")) {
    return 0;
  }
  for (const directive of directives) {
    const seconds = MAX_AGE.exec(directive)?.[1];
    if (seconds !== undefined) {
      return Math.min(Number(seconds) * MS_PER_SECOND, MAX_FRESH_MS);
    }
  }
  return DEFAULT_FRESH_MS;
}

interface Reply {
  body: Buffer;
  cacheControl: string | undefined;
}

/**
 * The body of a `200` answer to a GET of `url`, or undefined for any other
 * outcome: a status other than 200 (a redirect is never followed), a body
 * past {@link MAX_DOCUMENT_BYTES}, an error, or the deadline.
 */
function exchange(url: URL, timeoutMs: number): Promise<Reply | undefined> {
  return new Promise((resolve) => {
    const request = get(url, {
      agent: false,
      lookup: vettedLookup,
      ca: overrides.ca,
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const give = (reply: Reply | undefined) => {
      resolve(reply);
      request.destroy();
    };
    request.on("error", () => give(undefined));
    request.on("response", (response) => {
      if (response.statusCode !== HTTP_OK) {
        give(undefined);
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_DOCUMENT_BYTES) {
          give(undefined);
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () =>
        give({
          body: Buffer.concat(chunks),
          cacheControl: response.headers["cache-control"],
        }),
      );
      response.on("error", () => give(undefined));
      response.on("close", () => give(undefined));
    });
  });
}

/**
 * Fetches the metadata document `clientId` names, an `https` URL that passed
 * `clientIdUrlRefusal`. The answer is undefined, whatever the reason, when the
 * document could not be fetched: a host outside the public addresses (checked
 * on an IP literal before the request and on every address a name resolves
 * to), a DNS, connection or TLS failure, a redirect or any status but 200, a
 * body over {@link MAX_DOCUMENT_BYTES}, or no answer within
 * {@link FETCH_TIMEOUT_MS}.
 */
export async function fetchMetadataDocument(
  clientId: string,
): Promise<FetchedDocument | undefined> {
  const url = new URL(clientId);
  const literal = addressOfLiteral(url.hostname);
  if (isIP(literal) !== 0 && !mayConnectTo(literal)) return undefined;
  const reply = await exchange(url, overrides.timeoutMs ?? FETCH_TIMEOUT_MS);
  if (reply === undefined) return undefined;
  return {
    body: reply.body.toString("utf8"),
    freshForMs: freshForMs(reply.cacheControl),
  };
}
