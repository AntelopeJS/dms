import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  SessionModel,
  type User,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { expect } from "chai";
import {
  generateAccessToken,
  internal,
  isRejectedBearerToken,
} from "../../implementations/dms-auth";
import {
  expectUnauthorized,
  insertTokenUser,
  signFor,
} from "../helpers/forged-tokens";

const TENANT_ID = "session-revocation-tenant";

async function insertSession(userId: string): Promise<string> {
  const now = new Date();
  const [id] = await GetModel(SessionModel).insert({
    userId,
    userAgent: "",
    ip: "",
    browser: "Unknown",
    os: "Unknown",
    deviceType: "desktop",
    location: "",
    createdAt: now,
    lastActiveAt: now,
  });
  return id;
}

function validateAccess(token: string): Promise<User> {
  return internal.AuthUserValidator(internal.AuthUserAuthenticator(token));
}

describe("[unit] auth access token bound to its session", () => {
  let user: User;
  let otherUser: User;

  beforeEach(async () => {
    user = await insertTokenUser();
    otherUser = await insertTokenUser();
  });

  afterEach(async () => {
    const sessions = GetModel(SessionModel);
    await sessions.deleteByUserId(user._id);
    await sessions.deleteByUserId(otherUser._id);
    await GetModel(UserModel).delete(user._id);
    await GetModel(UserModel).delete(otherUser._id);
  });

  it("accepts the token while its session exists", async () => {
    const sessionId = await insertSession(user._id);
    const { token } = generateAccessToken(TENANT_ID, user, sessionId);
    expect((await validateAccess(token))._id).to.equal(user._id);
    expect(await isRejectedBearerToken(`Bearer ${token}`)).to.equal(false);
  });

  it("refuses the token once its session is deleted", async () => {
    const sessionId = await insertSession(user._id);
    const { token } = generateAccessToken(TENANT_ID, user, sessionId);
    await GetModel(SessionModel).delete(sessionId);

    await expectUnauthorized(() => validateAccess(token));
    await expectUnauthorized(() =>
      internal.AuthRawUserValidator(internal.AuthUserAuthenticator(token)),
    );
    expect(
      await internal.IfAuthUserValidator(
        internal.IfAuthUserAuthenticator(token),
      ),
    ).to.equal(undefined);
    expect(await isRejectedBearerToken(`Bearer ${token}`)).to.equal(true);
  });

  it("keeps the user's other sessions working when one is deleted", async () => {
    const revokedId = await insertSession(user._id);
    const keptId = await insertSession(user._id);
    const revoked = generateAccessToken(TENANT_ID, user, revokedId).token;
    const kept = generateAccessToken(TENANT_ID, user, keptId).token;
    await GetModel(SessionModel).delete(revokedId);

    await expectUnauthorized(() => validateAccess(revoked));
    expect((await validateAccess(kept))._id).to.equal(user._id);
  });

  it("refuses a token naming another user's session", async () => {
    const foreignSessionId = await insertSession(otherUser._id);
    const { token } = generateAccessToken(TENANT_ID, user, foreignSessionId);
    await expectUnauthorized(() => validateAccess(token));
  });

  it("refuses a signed token without a session claim", async () => {
    const token = signFor(user, { tenantId: TENANT_ID, purpose: "access" });
    await expectUnauthorized(() => validateAccess(token));
    expect(await isRejectedBearerToken(`Bearer ${token}`)).to.equal(true);
  });
});
