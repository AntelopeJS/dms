import { afterEach, describe, expect, it } from "vitest";
import { createServerRoutesFixture } from "./helpers/server-routes-fixture";
import {
  answerOverrides,
  cookiesOf,
  USER,
} from "./helpers/server-routes-fixtures";

const ROUTE = "/api/_auth/language";
const LANGUAGE_WRITE = "/dms/pages/settings/user/region/preferences";

async function pickEnglish(base: string) {
  return {
    cookie: await cookiesOf(base, "/auth/login", {
      body: { email: "ada@example.test", password: "secret" },
    }),
    body: { language: "en", email: "eve@example.test" },
  };
}

describe("POST /api/_auth/language", () => {
  const fixture = createServerRoutesFixture();

  afterEach(() => answerOverrides.clear());

  it("stores the language and writes it into the session in one answer, with the tokens the browser holds (fails when a page opened right after reads the old language, or a refresh token is spent on it)", async () => {
    answerOverrides.set(LANGUAGE_WRITE, {
      status: 200,
      body: { language: "en", timeZone: "auto" },
    });
    const changed = await fixture.askDms(ROUTE, pickEnglish);
    expect(changed.calls.map(({ path, body }) => ({ path, body }))).toEqual([
      { path: LANGUAGE_WRITE, body: { language: "en" } },
    ]);
    expect(changed.calls[0].authorization).toMatch(/^Bearer header\./);
    expect(changed.body).toMatchObject({
      user: { ...USER, language: "en" },
      session: { activeTenantId: "t1" },
    });
    expect(changed.cookies).toHaveLength(1);
    expect(changed.cookies[0].name).toMatch(/^dms_session_/);
    expect(changed.cookies[0].value).toMatchObject({
      user: { ...USER, language: "en" },
      refreshToken: "refresh-1",
      persistent: false,
    });
  });

  it("leaves the session as it is when the backend refuses the language, and calls no backend signed out", async () => {
    answerOverrides.set(LANGUAGE_WRITE, { status: 400, body: {} });
    const refused = await fixture.askDms(ROUTE, pickEnglish);
    expect(refused.status).toBe(400);
    expect(refused.cookies).toEqual([]);

    const signedOut = await fixture.askDms(ROUTE, { body: { language: "en" } });
    expect(signedOut.status).toBe(401);
    expect(signedOut.calls).toEqual([]);
  });
});
