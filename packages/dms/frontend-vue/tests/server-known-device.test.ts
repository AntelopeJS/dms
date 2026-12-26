import { afterEach, describe, expect, it } from "vitest";
import { createServerRoutesFixture } from "./helpers/server-routes-fixture";
import {
  answerOverrides,
  cookiesOf,
  sealedCookie,
  signedIn,
  type Answer,
} from "./helpers/server-routes-fixtures";

const LOGIN = { email: "ada@example.test", password: "secret" };
const ATTRIBUTES = "Path=/auth; HttpOnly; SameSite=Lax; Max-Age=15552000";

const fixture = createServerRoutesFixture();

function replyWithDevice(path: string, token: string): void {
  const { status, body } = signedIn("login", "refresh-1");
  answerOverrides.set(path, {
    status,
    body: { ...Object(body), device_token: token },
  });
}

const deviceCookie = (answer: Answer) =>
  answer.cookies.find(({ name }) => name.startsWith("dms_known_device"));

afterEach(() => answerOverrides.clear());

describe("the browser its accounts know", () => {
  it("keeps the token a sign-in answers in a sealed cookie, and out of the answer", async () => {
    const answer = await fixture.askDms("/auth/login", () => {
      replyWithDevice("/api/auth/login", "device-1");
      return Promise.resolve({ body: LOGIN });
    });

    expect(deviceCookie(answer)).toMatchObject({
      attributes: ATTRIBUTES,
      value: ["device-1"],
    });
    expect(JSON.stringify(answer.body)).not.toContain("device-1");
  });

  it("sends the tokens it keeps with the next sign-in, whatever the page sends (fails when the page's body wins)", async () => {
    const answer = await fixture.askDms("/auth/login", async (base) => {
      replyWithDevice("/api/auth/login", "device-1");
      return {
        cookie: await cookiesOf(base, "/auth/login", { body: LOGIN }),
        body: { ...LOGIN, device_tokens: ["from-the-page"] },
      };
    });

    expect(answer.calls[0].body).toMatchObject({ device_tokens: ["device-1"] });
  });

  it("keeps the last five tokens, the newest first", async () => {
    const kept = ["a", "b", "c", "d", "e"];
    const answer = await fixture.askDms("/auth/verify-2fa", () => {
      replyWithDevice("/api/auth/verify-2fa", "device-1");
      return Promise.resolve({
        cookie: sealedCookie("dms_known_device", kept),
        body: { token: "challenge-1", code: "123456" },
      });
    });

    expect(deviceCookie(answer)?.value).toEqual([
      "device-1",
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("is known after a password reset, and the page never sees the token", async () => {
    const answer = await fixture.askDms("/auth/reset-password", () => {
      answerOverrides.set("/api/auth/reset-password", {
        status: 200,
        body: { device_token: "device-2" },
      });
      return Promise.resolve({
        body: { email: LOGIN.email, token: "ABCDE23456", password: "New-1!" },
      });
    });

    expect(answer.calls.map(({ path }) => path)).toEqual([
      "/api/auth/reset-password",
    ]);
    expect(deviceCookie(answer)?.value).toEqual(["device-2"]);
    expect(answer.body).toEqual({ success: true });
  });
});
