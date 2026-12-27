import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { z } from "zod";
import { OAuthAuthorizationModel } from "../../../db/models";
import {
  approveAs,
  authorizationQuery,
  connectAgent,
  consentRequestOf,
  pkcePair,
  REDIRECT_URI,
  refreshTokens,
  registerAgent,
  responseParams,
  tokenRequest,
} from "../../helpers/agent-oauth";
import {
  clientOf,
  freshTenantId,
  mcpPost,
  newMember,
  type Person,
  readerOf,
  SALES_PAGE,
} from "../../helpers/data-tools";
import { resetDatabase } from "../../helpers/db";
import { createClient } from "../../helpers/http";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_MULTIPLE_CHOICES = 300;
const PASSWORD = "TestPassw0rd!";
const NEW_PASSWORD = "Recovered26!";
const SECURITY = "/settings/user/security";
const LIST = { jsonrpc: "2.0" as const, id: 1, method: "tools/list" };

async function resetPassword(person: Person): Promise<void> {
  const users = GetModel(UserModel);
  const email = (await users.get(person.userId))?.email;
  await createClient().post("/api/auth/forgot-password", { email });
  const token = (await users.get(person.userId))?.forgotPasswordToken;
  const reset = await createClient().post("/api/auth/reset-password", {
    email,
    token,
    password: NEW_PASSWORD,
  });
  expect(reset.status, JSON.stringify(reset.data)).to.be.below(
    HTTP_MULTIPLE_CHOICES,
  );
}

async function changePassword(person: Person): Promise<void> {
  const changed = await clientOf(person).post(
    pageRoutePath(SECURITY, "/password"),
    { currentPassword: PASSWORD, password: NEW_PASSWORD },
  );
  expect(changed.status, JSON.stringify(changed.data)).to.equal(HTTP_OK);
}

async function signOutOthers(person: Person): Promise<void> {
  const revoked = await clientOf(person).delete(
    pageRoutePath(SECURITY, "/other-sessions"),
  );
  expect(revoked.status, JSON.stringify(revoked.data)).to.equal(HTTP_OK);
}

/** A code `person` approved for a new agent, and what exchanging it sends. */
async function approvedCode(person: Person): Promise<Record<string, string>> {
  const clientId = await registerAgent();
  const { verifier, challenge } = pkcePair();
  const requestId = await consentRequestOf(
    authorizationQuery(clientId, challenge),
  );
  const approved = await approveAs(person, requestId, {
    tenantId: person.tenantId,
    scope: "read",
  });
  return {
    grant_type: "authorization_code",
    code: z.string().parse(responseParams(approved.data).get("code")),
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
  };
}

/** Runs `effect` once a code is spent, before its connection opens. */
function afterCodeSpent(effect: () => Promise<void>): () => void {
  const original = Object.getOwnPropertyDescriptor(
    OAuthAuthorizationModel.prototype,
    "spendCode",
  );
  if (!original) throw new Error("OAuthAuthorizationModel has no spendCode");
  const restore = () => {
    Object.defineProperty(
      OAuthAuthorizationModel.prototype,
      "spendCode",
      original,
    );
  };
  OAuthAuthorizationModel.prototype.spendCode = async function (
    this: OAuthAuthorizationModel,
    authorizationId: string,
    codeHash: string,
  ) {
    restore();
    const isSpent = await this.spendCode(authorizationId, codeHash);
    await effect();
    return isSpent;
  };
  return restore;
}

describe("[integration] auth/agent access ends with the sessions", () => {
  let member: Person;

  beforeEach(async () => {
    await resetDatabase();
    member = await newMember(
      freshTenantId("agent-access"),
      readerOf(SALES_PAGE),
    );
  });

  for (const [name, signOut] of Object.entries({
    "a password reset": resetPassword,
    "a password change": changePassword,
    "signing out the other sessions": signOutOthers,
  })) {
    it(`ends the agent connections of the account on ${name}, and no other`, async () => {
      const agent = await connectAgent(member);
      const bystander = await newMember(member.tenantId, readerOf(SALES_PAGE));
      const otherAgent = await connectAgent(bystander);
      expect((await mcpPost(agent.tokens.access_token, LIST)).status).to.equal(
        HTTP_OK,
      );

      await signOut(member);

      expect((await mcpPost(agent.tokens.access_token, LIST)).status).to.equal(
        HTTP_UNAUTHORIZED,
      );
      expect(
        (await refreshTokens(agent.clientId, agent.tokens.refresh_token))
          .status,
      ).to.equal(HTTP_BAD_REQUEST);
      expect(
        (await mcpPost(otherAgent.tokens.access_token, LIST)).status,
      ).to.equal(HTTP_OK);
    });
  }

  it("refuses a code approved before the password was reset", async () => {
    const exchange = await approvedCode(member);
    await resetPassword(member);

    expect((await tokenRequest(exchange)).status).to.equal(HTTP_BAD_REQUEST);
  });

  it("opens no connection for a code being exchanged during the reset", async () => {
    const exchange = await approvedCode(member);
    const restore = afterCodeSpent(() => resetPassword(member));
    try {
      expect((await tokenRequest(exchange)).status).to.equal(HTTP_BAD_REQUEST);
    } finally {
      restore();
    }
  });
});
