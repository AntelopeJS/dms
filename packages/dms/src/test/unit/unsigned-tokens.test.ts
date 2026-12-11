import { HTTPResult } from "@antelopejs/interface-api";
import { assert, expect } from "chai";
import { sign } from "jsonwebtoken";
import { getAuthConfig } from "../../config";
import { assertValidOAuthState, signOAuthState } from "../../routes/oauth";
import { verifyUserToken } from "../../implementations/dms-auth/services";
import { signUploadToken, verifyUploadToken } from "../../utils";

type Claims = Record<string, string>;

const base64Url = (value: Claims): string =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** A token whose header says `alg: none` and whose signature is empty. */
function unsigned(claims: Claims): string {
  return `${base64Url({ alg: "none", typ: "JWT" })}.${base64Url(claims)}.`;
}

function expectStateRefused(state: string): void {
  try {
    assertValidOAuthState(state, state, "github");
  } catch (error: unknown) {
    assert.instanceOf(error, HTTPResult);
    return;
  }
  expect.fail("expected the state to be refused");
}

describe("[unit] a token that is not signed with HS256 is refused", () => {
  const stateClaims = {
    provider: "github",
    nonce: "0123456789abcdef",
    purpose: "oauth-state",
  };

  it("on the user token path: alg none", () => {
    expect(verifyUserToken(unsigned({ id: "u1", purpose: "access" }))).to.equal(
      null,
    );
  });

  it("on the upload token path: alg none", () => {
    const token = unsigned({ purpose: "file-upload", storage: "s3-evil" });
    expect(verifyUploadToken(token)).to.equal(null);
  });

  it("on the OAuth state path: alg none", () => {
    expectStateRefused(unsigned(stateClaims));
  });

  it("on the OAuth state path: HS512 with the right secret", () => {
    const state = sign(
      stateClaims,
      `oauth-state:${getAuthConfig().jwtSecret}`,
      {
        algorithm: "HS512",
      },
    );
    expectStateRefused(state);
  });

  it("still accepts the tokens each path mints itself", () => {
    expect(verifyUploadToken(signUploadToken({ storage: "s3" }))).to.not.equal(
      null,
    );
    const state = signOAuthState("github");
    expect(() => assertValidOAuthState(state, state, "github")).to.not.throw();
  });
});
