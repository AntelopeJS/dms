import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  getExternalIdentities,
  linkExternalIdentity,
} from "@antelopejs/interface-dms/auth";
import { SessionModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import {
  MemberAiCredentialModel,
  UserEmailChangesModel,
  UserKnownDevicesModel,
} from "../../../db";
import { knownDevice } from "../../../routes/authentication";
import {
  connectAgent,
  type IssuedTokens,
  refreshTokens,
} from "../../helpers/agent-oauth";
import {
  loginUser,
  parseAuthBody,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite } from "../../helpers/emails";
import {
  findUserByEmail,
  seedUserInvite,
  updateUserByEmail,
} from "../../helpers/fixtures";
import { createClient } from "../../helpers/http";
import { RealtimeClient } from "../../helpers/realtime-client";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const RESET_CODE = "OLDRSTCODE";
const NEW_PASSWORD = "InviteePassw0rd!";
const TEST_TIMEOUT_MS = 20 * 1000;

const validateResetCode = (email: string) =>
  createClient().post("/api/auth/validate-forgot-password-token", {
    email,
    token: RESET_CODE,
  });

async function signUpInvited(email: string): Promise<void> {
  const { token } = await seedUserInvite({ email });
  const response = await createClient().post("/api/auth/signup", {
    name: "Invitee",
    email,
    password: NEW_PASSWORD,
    token,
  });
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
}

/** Runs `effect` once the sessions of an account are deleted the first time. */
function afterFirstSignOut(effect: () => Promise<void>): () => void {
  const original = Object.getOwnPropertyDescriptor(
    SessionModel.prototype,
    "deleteByUserId",
  );
  if (!original) throw new Error("SessionModel has no deleteByUserId");
  const restore = () => {
    Object.defineProperty(SessionModel.prototype, "deleteByUserId", original);
  };
  SessionModel.prototype.deleteByUserId = async function (
    this: SessionModel,
    userId: string,
  ) {
    restore();
    await this.deleteByUserId(userId);
    await effect();
  };
  return restore;
}

describe("[integration] auth/sign-up over an unvalidated account", function () {
  this.timeout(TEST_TIMEOUT_MS);

  let earlier: RegisteredUser;
  let other: RegisteredUser;
  let agent: { clientId: string; tokens: IssuedTokens };

  captureEmailsInSuite();

  beforeEach(async () => {
    await resetDatabase();
    await registerUser({ owner: true });
    earlier = await registerUser();
    other = await registerUser();
    agent = await connectAgent({ ...earlier, tenantId: DEFAULT_TENANT_ID });
    await linkExternalIdentity(earlier.userId, {
      provider: "google",
      providerAccountId: "earlier-holder",
      email: "earlier-holder@test.local",
    });
    await updateUserByEmail(earlier.email, {
      isValidated: false,
      forgotPasswordToken: RESET_CODE,
      forgotPasswordRequestedAt: new Date(),
      twoFactorMethods: ["totp"],
      twoFactorSecret: "earlier-secret",
      twoFactorBackupCodes: ["earlier-backup-code"],
    });
    const members = GetModel(TenantMemberModel, DEFAULT_TENANT_ID);
    const seat = await members.getByUser(earlier.userId);
    if (!seat) throw new Error("The earlier holder has no seat to leave");
    await members.delete(seat._id);
    const resetCode = await validateResetCode(earlier.email);
    expect(resetCode.status, JSON.stringify(resetCode.data)).to.equal(HTTP_OK);
  });

  const signUp = (email = earlier.email) => signUpInvited(email);

  it("signs the invitee in with their password alone", async () => {
    await signUp();
    const { accessToken } = await loginUser(earlier.email, NEW_PASSWORD);
    expect(accessToken).to.be.a("string");
  });

  it("leaves no provider account and no reset code of the earlier holder", async () => {
    await signUp();
    expect(await getExternalIdentities(earlier.userId)).to.deep.equal([]);
    const resetCode = await validateResetCode(earlier.email);
    expect(resetCode.status).to.equal(HTTP_BAD_REQUEST);
  });

  it("ends the agent connections of the earlier holder", async () => {
    await signUp();
    const refreshed = await refreshTokens(
      agent.clientId,
      agent.tokens.refresh_token,
    );
    expect(refreshed.status, JSON.stringify(refreshed.data)).to.equal(
      HTTP_BAD_REQUEST,
    );
  });

  it("leaves nothing the earlier holder did with the account", async () => {
    const { userId } = earlier;
    const sessions = await GetModel(SessionModel).getByUserId(userId);
    const now = new Date();
    await GetModel(UserEmailChangesModel).replacePending({
      userId,
      email: "earlier-holder@test.local",
      codeHash: "hash",
      requestedAt: now,
    });
    await GetModel(UserKnownDevicesModel).remember(userId, "earlier", now);
    await GetModel(MemberAiCredentialModel).save(userId, {
      provider: "claude",
    });
    await updateUserByEmail(earlier.email, {
      avatar: { key: "avatars/earlier-holder.png" },
      timeZone: "Europe/Brussels",
      lastActiveAt: now,
    });

    await signUp();

    for (const { _id } of sessions) {
      expect(await GetModel(SessionModel).get(_id)).to.equal(undefined);
    }
    expect(await GetModel(UserEmailChangesModel).findPending(userId)).to.equal(
      undefined,
    );
    expect(
      await GetModel(UserKnownDevicesModel).listFingerprints(userId),
    ).to.not.include("earlier");
    expect(await GetModel(MemberAiCredentialModel).find(userId)).to.equal(
      undefined,
    );
    const account = await findUserByEmail(earlier.email);
    expect(account.avatar).to.equal(null);
    expect(account.timeZone).to.equal(null);
    expect(account.lastActiveAt).to.equal(null);
  });

  it("knows no device of the earlier holder", async () => {
    const { device_token: earlierDevice } = parseAuthBody(
      await createClient().post("/api/auth/login", {
        email: other.email,
        password: other.password,
      }),
    );
    expect(earlierDevice).to.be.a("string");
    const account = await findUserByEmail(other.email);
    expect(knownDevice(account, [earlierDevice ?? ""])).to.be.a("string");
    await updateUserByEmail(other.email, { isValidated: false });

    await signUp(other.email);

    expect(
      knownDevice(await findUserByEmail(other.email), [earlierDevice ?? ""]),
    ).to.equal(undefined);
  });
});

describe("[integration] auth/a sign-up over an unvalidated account in use", () => {
  captureEmailsInSuite();
  beforeEach(resetDatabase);

  it("ends a stream the earlier holder opens during the sign-up", async () => {
    await registerUser({ owner: true });
    const earlier = await registerUser();
    await updateUserByEmail(earlier.email, { isValidated: false });
    const streams: RealtimeClient[] = [];
    const restore = afterFirstSignOut(async () => {
      const { accessToken } = await loginUser(earlier.email, earlier.password);
      streams.push(await RealtimeClient.open(accessToken));
    });
    try {
      await signUpInvited(earlier.email);
      expect(streams).to.have.length(1);
      expect(await streams[0]?.ends()).to.equal(true);
    } finally {
      restore();
      for (const stream of streams) stream.close();
    }
  });
});
