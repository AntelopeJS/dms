import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { expect } from "chai";
import { sign } from "jsonwebtoken";
import {
  generateAccessToken,
  generateRefreshToken,
  generateTenantAssignmentToken,
  generateTwoFactorToken,
  internal,
  validateRefreshToken,
} from "../../implementations/dms-auth";
import {
  expectUnauthorized,
  insertTokenUser,
  signFor,
} from "../helpers/forged-tokens";
import { sessionAccessToken } from "../helpers/session-token";

const TENANT_ID = "purpose-test-tenant";

describe("[unit] auth token purpose separation", () => {
  let user: User;

  before(async () => {
    user = await insertTokenUser();
  });

  after(async () => {
    if (user) await GetModel(UserModel).delete(user._id);
  });

  function validateAccess(token: string): Promise<User> {
    return internal.AuthUserValidator(internal.AuthUserAuthenticator(token));
  }

  it("accepts an access token only as access", async () => {
    const token = await sessionAccessToken(TENANT_ID, user);
    expect((await validateAccess(token))._id).to.equal(user._id);
    await expectUnauthorized(() => validateRefreshToken(token));
  });

  it("accepts a refresh token only as refresh", async () => {
    const { token } = generateRefreshToken(TENANT_ID, user, randomUUID());
    expect((await validateRefreshToken(token)).id).to.equal(user._id);
    await expectUnauthorized(() => validateAccess(token));
  });

  it("rejects an MFA challenge as access, raw-user, owner or refresh credentials", async () => {
    const { token } = generateTwoFactorToken(TENANT_ID, user);
    const input = { id: user._id, tenantId: TENANT_ID, rawToken: token };
    await expectUnauthorized(() => validateAccess(token));
    expect(internal.IfAuthUserAuthenticator(token)).to.equal(undefined);
    await expectUnauthorized(() => internal.AuthUserValidator(input));
    await expectUnauthorized(() => internal.AuthRawUserValidator(input));
    await expectUnauthorized(() => internal.AuthOwnerOnlyValidator(input));
    await expectUnauthorized(() => validateRefreshToken(token));
    expect(await internal.IfAuthUserValidator(input)).to.equal(undefined);
  });

  it("rejects a tenant-assignment token as access or refresh credentials", async () => {
    const { token } = generateTenantAssignmentToken(user);
    await expectUnauthorized(() => validateAccess(token));
    await expectUnauthorized(() => validateRefreshToken(token));
  });

  it("rejects old untyped tokens instead of retaining the token-confusion bypass", async () => {
    const token = signFor(user, {});
    await expectUnauthorized(() => validateAccess(token));
    await expectUnauthorized(() => validateRefreshToken(token));
  });

  it("rejects a signed refresh token whose session is missing or no string", async () => {
    for (const sessionId of [undefined, "", 1]) {
      const token = signFor(user, { sessionId, purpose: "refresh" });
      await expectUnauthorized(() => validateRefreshToken(token));
    }
  });

  it("refuses to sign an access or refresh token without a session", () => {
    for (const generate of [generateAccessToken, generateRefreshToken]) {
      for (const sessionId of [undefined, ""]) {
        expect(() => generate(TENANT_ID, user, sessionId)).to.throw(
          "needs a sessionId",
        );
      }
    }
  });

  it("refuses, before any account lookup, claims that name no string user, tenant and session", async () => {
    const forged = [
      { id: { $ne: null }, tenantId: TENANT_ID, purpose: "access" },
      { id: user._id, purpose: "access" },
      { id: user._id, tenantId: TENANT_ID, sessionId: 1, purpose: "access" },
    ].map((claims) => sign(claims, "forged-secret"));
    for (const token of forged) {
      await expectUnauthorized(async () =>
        internal.AuthUserAuthenticator(token),
      );
      expect(internal.IfAuthUserAuthenticator(token)).to.equal(undefined);
    }
  });
});
