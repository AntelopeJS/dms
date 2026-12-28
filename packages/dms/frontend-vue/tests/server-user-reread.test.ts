import { afterEach, describe, expect, it } from "vitest";
import { createServerRoutesFixture } from "./helpers/server-routes-fixture";
import {
  answerOverrides,
  cookiesOf,
  USER,
} from "./helpers/server-routes-fixtures";

const ROUTE = "/api/_auth/user";
const CONFIRMATION = "/api/auth/member";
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
    answerOverrides.set(CONFIRMATION, { status: 200, body: RENAMED });
    const reread = await fixture.askDms(ROUTE, signedInAs(USER.email));

    expect(reread.calls.map((call) => call.path)).toEqual([CONFIRMATION]);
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

  it("restarts the delay before the next check only once the backend confirmed the membership (fails when saves keep a removed member signed in)", async () => {
    answerOverrides.set(CONFIRMATION, {
      status: 403,
      body: "error.not_a_member",
    });
    const removed = await fixture.askDms(
      ROUTE,
      signedInAs("revoked@example.test"),
    );

    expect(removed.calls.map((call) => call.path)).toEqual([
      CONFIRMATION,
      "/api/auth/refresh",
    ]);
    expect(removed.body).toEqual({});
    const session = removed.cookies.find((cookie) =>
      cookie.name.startsWith("dms_session_"),
    );
    expect(session?.value).toBe("");
  });

  it("renews the session when the backend refuses its access token", async () => {
    answerOverrides.set(CONFIRMATION, { status: 401, body: {} });
    const renewed = await fixture.askDms(ROUTE, signedInAs(USER.email));
    expect(renewed.body).toMatchObject({
      user: USER,
      session: { activeTenantId: "t2" },
    });
  });

  it("keeps the session and the time of its last check when the backend cannot answer, so a save that succeeded is not reported as failed", async () => {
    answerOverrides.set(CONFIRMATION, { status: 502, body: {} });
    const kept = await fixture.askDms(ROUTE, signedInAs(USER.email));
    expect(kept.status).toBe(200);
    expect(kept.body).toMatchObject({ user: USER });
    expect(kept.cookies).toEqual([]);
  });
});
