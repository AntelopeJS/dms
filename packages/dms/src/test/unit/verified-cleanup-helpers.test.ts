import { HTTPResult } from "@antelopejs/interface-api";
import { expect } from "chai";
import { verifyUserToken } from "../../implementations/dms-auth/services";
import { daysAgo, getOk, pointsOf, totalOf } from "../helpers/builder-orders";
import {
  expectUnauthorized,
  forge,
  HTTP_UNAUTHORIZED,
  refusalOf,
  resign,
  reuseKeyOf,
  signFor,
} from "../helpers/forged-tokens";
import { userFixture } from "../helpers/user-fixture";

describe("[unit] verified cleanup helpers (s07-r49, s01-r036)", () => {
  it("formats builder order series points, card totals and ISO offsets", () => {
    expect(
      pointsOf({
        series: [
          { x: "refunded", y: 1 },
          { x: "paid", y: 2 },
        ],
      }),
    ).to.equal("paid=2,refunded=1");
    expect(totalOf([{ data: [{ y: 400 }, { y: 305 }] }])).to.equal(705);
    expect(Number.isNaN(Date.parse(daysAgo(7)))).to.equal(false);
  });

  it("getOk forwards params, returns HTTP 200 responses, and fails with the serialized body otherwise", async () => {
    const calls: Array<{ route: string; config: unknown }> = [];
    const okResponse = { status: 200, data: { value: 42 } };
    const okClient = {
      async get(route: string, config?: { params?: Record<string, string> }) {
        calls.push({ route, config });
        return okResponse;
      },
    };
    expect(await getOk(okClient, "/stats", { from: "2026-01-01" })).to.equal(
      okResponse,
    );
    expect(await getOk(okClient, "/stats")).to.equal(okResponse);
    expect(calls).to.deep.equal([
      { route: "/stats", config: { params: { from: "2026-01-01" } } },
      { route: "/stats", config: { params: {} } },
    ]);

    const badClient = {
      async get() {
        return { status: 500, data: { error: "boom" } };
      },
    };
    let caught: unknown;
    try {
      await getOk(badClient, "/broken");
    } catch (error) {
      caught = error;
    }
    expect(caught).to.be.instanceOf(Error);
    expect(caught instanceof Error ? caught.message : "").to.include(
      '{"error":"boom"}',
    );
  });

  it("signs, resigns and replays tokens for a validated owner shaped like createUser", async () => {
    const user = userFixture({
      _id: "owner-1",
      email: "owner-1@acme.dev",
      name: "Invite extension user",
      authKey: "owner-1",
      isValidated: true,
      language: "en",
      password: null,
      owner: true,
    });

    const signed = signFor(user, { sessionId: "sess-1", purpose: "access" });
    const verified = verifyUserToken(signed);
    expect(verified?.id).to.equal(user._id);
    expect(verified?.sessionId).to.equal("sess-1");

    const replayed = verifyUserToken(
      reuseKeyOf(signed, { id: user._id, purpose: "access" }),
    );
    expect(replayed?.key).to.equal(verified?.key);

    const resigned = verifyUserToken(resign(signed, { jti: "jti-2" }));
    expect(resigned?.jti).to.equal("jti-2");

    expect(verifyUserToken(forge({ id: user._id }))).to.equal(null);

    const denialKey = "$dms.refusals.auth.invalid_session_token";
    const refusal = await refusalOf(() =>
      Promise.reject(new HTTPResult(HTTP_UNAUTHORIZED, denialKey)),
    );
    expect(refusal).to.deep.equal({
      status: HTTP_UNAUTHORIZED,
      body: denialKey,
    });
    await expectUnauthorized(() =>
      Promise.reject(new HTTPResult(HTTP_UNAUTHORIZED, denialKey)),
    );
  });
});
