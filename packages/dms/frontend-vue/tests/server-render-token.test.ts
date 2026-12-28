import { describe, expect, it, vi } from "vitest";
import { serveModuleRoutes } from "@antelopejs/dms-frontend/templates/vue/server/module-testing.mjs";
import { createServerRoutesFixture } from "./helpers/server-routes-fixture";
import { ask, renderToken } from "./helpers/server-routes-fixtures";

const RENDER_ROUTE = "/api/html/render";
const INVITE = '{"templateName":"Invite","props":{"name":"Ada"}}';
const OTHER_NAME = '{"templateName":"Invite","props":{"name":"Eve"}}';
/** No template exists here, so 404 is the answer of a request whose token was accepted. */
const ACCEPTED = 404;
const REFUSED = 401;

function send(base: string, token: string, rawBody: string) {
  return ask(base, RENDER_ROUTE, {
    origin: false,
    headers: { "x-dms-service-token": token },
    rawBody,
  });
}

describe("the token of an e-mail render", () => {
  const fixture = createServerRoutesFixture();

  it("renders no body but the one it was signed for, and is not spent by another", async () => {
    const { url } = fixture.moduleRoutes;
    const token = renderToken(INVITE);

    expect((await send(url, token, OTHER_NAME)).status).toBe(REFUSED);
    expect((await send(url, token, INVITE)).status).toBe(ACCEPTED);
    expect((await send(url, token, INVITE)).status).toBe(REFUSED);
  });

  it("renders no other body on a server that never saw the spent token", async () => {
    const token = renderToken(INVITE);
    expect((await send(fixture.moduleRoutes.url, token, INVITE)).status).toBe(
      ACCEPTED,
    );

    vi.resetModules();
    const { default: setup } = await import("../dms.server");
    const restarted = await serveModuleRoutes([{ id: "dms", setup }]);
    try {
      expect((await send(restarted.url, token, OTHER_NAME)).status).toBe(
        REFUSED,
      );
    } finally {
      await restarted.close();
    }
  });

  it("accepts one of two requests that carry the same token at once", async () => {
    const { url } = fixture.moduleRoutes;
    const token = renderToken(INVITE);

    const answers = await Promise.all([
      send(url, token, INVITE),
      send(url, token, INVITE),
    ]);

    expect(
      answers.map(({ status }) => status).toSorted((a, b) => a - b),
    ).toEqual([REFUSED, ACCEPTED]);
  });

  it("accepts the token of an older backend, which names no body, once", async () => {
    const { url } = fixture.moduleRoutes;
    const token = renderToken();

    expect((await send(url, token, INVITE)).status).toBe(ACCEPTED);
    expect((await send(url, token, INVITE)).status).toBe(REFUSED);
  });
});
