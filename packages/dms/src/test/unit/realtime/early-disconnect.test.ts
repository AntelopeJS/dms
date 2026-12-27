import {
  createServer,
  get,
  type IncomingMessage,
  type Server,
} from "node:http";
import type { RequestContext } from "@antelopejs/interface-api";
import { expect } from "chai";
import { z } from "zod";
import { openSseStream } from "../../../realtime";
import { recordedSseStream } from "../../helpers/recorded-sse-stream";

const Address = z.object({ port: z.number() });

const SETTLE_MS = 50;
const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

const closeOf = (request: IncomingMessage) =>
  new Promise((resolve) => request.once("close", resolve));

/** A request a browser made over HTTP, and the browser's end of it. */
async function browserRequest(server: Server, port: number) {
  const arrived = new Promise<IncomingMessage>((resolve) =>
    server.once("request", resolve),
  );
  const browser = get({ host: "127.0.0.1", port });
  browser.on("error", () => undefined);
  const request = await arrived;
  const { ctx } = recordedSseStream();
  const opened: RequestContext = { ...ctx, rawRequest: request };
  return { browser, request, ctx: opened };
}

/** Opens the stream as a route does: what to undo is known a little later. */
function openWithCleanup(ctx: RequestContext) {
  const stream = openSseStream(ctx);
  let cleanups = 0;
  stream.onClose(() => {
    cleanups += 1;
  });
  return { cleanups: () => cleanups };
}

describe("[unit] realtime — a browser that leaves early", () => {
  let server: Server;
  let port: number;

  beforeEach(async () => {
    server = createServer();
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    port = Address.parse(server.address()).port;
  });

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  it("runs the cleanup of a stream whose browser left before it opened (fails when only a later close is heard)", async () => {
    const { browser, request, ctx } = await browserRequest(server, port);
    const left = closeOf(request);
    browser.destroy();
    await left;

    const stream = openWithCleanup(ctx);

    await settle();
    expect(stream.cleanups()).to.equal(1);
  });

  it("keeps a stream until its browser leaves, then cleans up once (fails when a request read to its end counts as gone)", async () => {
    const { browser, request, ctx } = await browserRequest(server, port);
    const stream = openWithCleanup(ctx);

    await settle();
    expect(stream.cleanups()).to.equal(0);

    const left = closeOf(request);
    browser.destroy();
    await left;
    await settle();
    expect(stream.cleanups()).to.equal(1);
  });
});
