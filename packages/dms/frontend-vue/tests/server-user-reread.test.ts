import { afterEach, describe, expect, it } from "vitest";
import { createServerRoutesFixture } from "./helpers/server-routes-fixture";
import {
  answerOverrides,
  cookiesOf,
  USER,
} from "./helpers/server-routes-fixtures";

const ROUTE = "/api/_auth/user";
const RENAMED = { ...USER, name: "Ada Lovelace" };

function signedInAs(email: string) {
  return async (base: string) => ({
    cookie: await cookiesOf(base, "/auth/login", {
      body: { email, password: "secret" },
    }),
  });
}

describe("POST /api/_auth/user", () => {
  const fixture = createServerRoutesFixture();

  afterEach(() => answerOverrides.clear());

  it("shows the user as the backend has it now, in the session with the tokens the browser holds (fails when leaving the page during the request costs the refresh token)", async () => {
    answerOverrides.set("/api/auth/me", { status: 200, body: RENAMED });
    const reread = await fixture.askDms(ROUTE, signedInAs(USER.email));

    expect(reread.calls.map((call) => call.path)).toEqual(["/api/auth/me"]);
    expect(reread.body).toMatchObject({
      user: RENAMED,
      session: { activeTenantId: "t1" },
    });
    const session = reread.cookies.find((cookie) =>
      cookie.name.startsWith("dms_session_"),
    );
    expect(session?.value).toMatchObject({
      user: RENAMED,
      refreshToken: "refresh-1",
      persistent: false,
    });
  });

  it("asks for new tokens when the backend refuses the access token, and signs out when it refuses those too", async () => {
    answerOverrides.set("/api/auth/me", { status: 401, body: {} });
    const ended = await fixture.askDms(ROUTE, signedInAs(USER.email));
    expect(ended.calls.map((call) => call.path)).toEqual([
      "/api/auth/me",
      "/api/auth/refresh",
      "/api/auth/me",
    ]);
    expect(ended.body).toEqual({});
  });

  it("keeps the session as it is when the backend cannot answer, so a save that succeeded is not reported as failed", async () => {
    answerOverrides.set("/api/auth/me", { status: 502, body: {} });
    const kept = await fixture.askDms(ROUTE, signedInAs(USER.email));
    expect(kept.status).toBe(200);
    expect(kept.body).toMatchObject({ user: USER });
    expect(kept.cookies).toEqual([]);
  });
});
