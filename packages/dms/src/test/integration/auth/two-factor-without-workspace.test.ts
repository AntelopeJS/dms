import { createHash } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { linkExternalIdentity } from "@antelopejs/interface-dms/auth";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  type TenantMember,
  TenantMemberModel,
} from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { z } from "zod";
import { getAuthConfig, type OAuthConfig } from "../../../config";
import { validateTenantAssignmentToken } from "../../../implementations/dms-auth";
import { deriveOAuthRelaySecret, signOAuthState } from "../../../routes/oauth";
import { type RegisteredUser, registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { updateUserByEmail } from "../../helpers/fixtures";
import { createClient } from "../../helpers/http";
import { parseBody } from "../../helpers/parse-body";
import { tryWrongCodes, verify } from "../../helpers/two-factor";

const HTTP_OK = 200;
const BACKUP_CODE = "BACKUP01";
const PROVIDER = "google";
const PROVIDER_ACCOUNT_ID = "provider-account";

const AssignmentBody = z.strictObject({
  requires_tenant_assignment: z.literal(true),
  tenant_assignment_token: z.string(),
  user: z.object({ _id: z.string() }),
});

interface SignInAnswer {
  requires_2fa?: boolean;
  two_factor_token: string;
  requires_tenant_assignment?: boolean;
  tenant_assignment_token: string;
  access_token?: string;
}

describe("[integration] auth/second factor of an account without a workspace", () => {
  let user: RegisteredUser;
  let previousOAuth: OAuthConfig | undefined;
  const { fetch: realFetch } = globalThis;

  const members = () => GetModel(TenantMemberModel, DEFAULT_TENANT_ID);

  async function leaveWorkspace(): Promise<TenantMember> {
    const seat = await members().getByUser(user.userId);
    if (!seat) throw new Error("The user has no seat to leave");
    await members().delete(seat._id);
    return seat;
  }

  const enableSecondFactor = () =>
    updateUserByEmail(user.email, {
      twoFactorMethods: ["totp"],
      twoFactorBackupCodes: [
        createHash("sha256").update(BACKUP_CODE).digest("hex"),
      ],
    });

  async function passwordSignIn(): Promise<SignInAnswer> {
    const { email, password } = user;
    const response = await createClient().post<SignInAnswer>(
      "/api/auth/login",
      { email, password },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    return response.data;
  }

  async function providerSignIn(): Promise<SignInAnswer> {
    await linkExternalIdentity(user.userId, {
      provider: PROVIDER,
      providerAccountId: PROVIDER_ACCOUNT_ID,
      email: user.email,
    });
    getAuthConfig().oauth = {
      providers: { [PROVIDER]: { clientId: "id", clientSecret: "secret" } },
    };
    globalThis.fetch = async () =>
      Response.json({
        access_token: "provider-token",
        sub: PROVIDER_ACCOUNT_ID,
        email: user.email,
        email_verified: true,
      });
    const state = signOAuthState(PROVIDER);
    const response = await createClient().post<SignInAnswer>(
      `/api/auth/oauth/${PROVIDER}/callback`,
      { code: "code", state, state_cookie: state },
      { headers: { "x-dms-oauth-relay": deriveOAuthRelaySecret() } },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    return response.data;
  }

  beforeEach(async () => {
    previousOAuth = getAuthConfig().oauth;
    await resetDatabase();
    await registerUser({ owner: true });
    user = await registerUser();
  });

  afterEach(() => {
    getAuthConfig().oauth = previousOAuth;
    globalThis.fetch = realFetch;
  });

  for (const [entry, signIn] of [
    ["password", passwordSignIn],
    ["provider", providerSignIn],
  ] as const) {
    it(`gives a ${entry} sign-in the assignment token only after a right code`, async () => {
      await leaveWorkspace();
      await enableSecondFactor();

      const challenge = await signIn();
      expect(challenge).to.have.all.keys(
        "requires_2fa",
        "two_factor_token",
        "methods",
      );
      await tryWrongCodes(challenge.two_factor_token, 1);

      const verified = await verify(
        challenge.two_factor_token,
        "backup",
        BACKUP_CODE,
      );
      expect(verified.status, JSON.stringify(verified.data)).to.equal(HTTP_OK);
      const { tenant_assignment_token: assignment } = parseBody(
        AssignmentBody,
        verified,
      );
      const assigned = await validateTenantAssignmentToken(assignment);
      expect(assigned.id).to.equal(user.userId);
    });

    it(`gives a ${entry} sign-in without a second factor the assignment token at once`, async () => {
      await leaveWorkspace();
      const answer = await signIn();
      expect(answer.requires_tenant_assignment).to.equal(true);
      expect(answer).to.not.have.property("access_token");
    });
  }

  it("opens the session of a workspace joined while the challenge was open", async () => {
    const seat = await leaveWorkspace();
    await enableSecondFactor();
    const { two_factor_token: token } = await passwordSignIn();
    await members().insert(seat);

    const verified = await verify(token, "backup", BACKUP_CODE);
    expect(verified.status, JSON.stringify(verified.data)).to.equal(HTTP_OK);
    expect(verified.data.access_token).to.be.a("string");
  });
});
