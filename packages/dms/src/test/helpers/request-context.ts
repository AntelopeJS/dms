import {
  type IncomingHttpHeaders,
  IncomingMessage,
  ServerResponse,
} from "node:http";
import { Socket } from "node:net";
import { HTTPResult, type RequestContext } from "@antelopejs/interface-api";

const DEFAULT_URL = "http://localhost/";

class PeerSocket extends Socket {
  override readonly remoteAddress: string;

  constructor(peerAddress: string) {
    super();
    this.remoteAddress = peerAddress;
  }
}

/**
 * A request context over a real, unconnected request and response, with no
 * headers unless `authorization` or `headers` is given, and an optional socket
 * peer address.
 */
export function requestContextFixture(
  url: URL = new URL(DEFAULT_URL),
  authorization?: string,
  peerAddress?: string,
  headers?: IncomingHttpHeaders,
): RequestContext {
  const socket =
    peerAddress !== undefined ? new PeerSocket(peerAddress) : new Socket();
  const rawRequest = new IncomingMessage(socket);
  if (headers !== undefined) {
    rawRequest.headers = headers;
  }
  if (authorization !== undefined) {
    rawRequest.headers.authorization = authorization;
  }
  return {
    rawRequest,
    rawResponse: new ServerResponse(rawRequest),
    url,
    routeParameters: {},
    response: new HTTPResult(),
  };
}

/** A request context that throws on any read, for code that must never touch it. */
export function untouchedRequestContext(): RequestContext {
  return new Proxy(requestContextFixture(), {
    get: () => {
      throw new Error("The code read the request context");
    },
  });
}
