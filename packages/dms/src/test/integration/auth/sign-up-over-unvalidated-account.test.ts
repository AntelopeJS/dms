import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  getExternalIdentities,
  linkExternalIdentity,
} from "@antelopejs/interface-dms/auth";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import {
  connectAgent,
  type IssuedTokens,
  refreshTokens,
} from "../../helpers/agent-oauth";
import {
  loginUser,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite } from "../../helpers/emails";
import { seedUserInvite, updateUserByEmail } from "../../helpers/fixtures";
import { createClient } from "../../helpers/http";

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

describe("[integration] auth/sign-up over an unvalidated account", function () {
  this.timeout(TEST_TIMEOUT_MS);

  let earlier: RegisteredUser;
  let agent: { clientId: string; tokens: IssuedTokens };

  captureEmailsInSuite();

  beforeEach(async () => {
    await resetDatabase();
    await registerUser({ owner: true });
    earlier = await registerUser();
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

  const signUp = async () => {
    const { token } = await seedUserInvite({ email: earlier.email });
    const response = await createClient().post("/api/auth/signup", {
      name: "Invitee",
      email: earlier.email,
      password: NEW_PASSWORD,
      token,
    });
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  };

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
});
