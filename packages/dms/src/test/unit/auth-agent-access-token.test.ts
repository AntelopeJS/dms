import { randomUUID } from "node:crypto";
import { HTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { assert, expect } from "chai";
import { AgentConnectionModel } from "../../db/models";
import {
  generateAgentAccessToken,
  internal,
  validateRefreshToken,
} from "../../implementations/dms-auth";
import { revokeAgentConnection } from "../../implementations/dms-auth/services";

const TENANT_ID = "agent-token-test-tenant";
const HTTP_UNAUTHORIZED = 401;
const HOUR_MS = 60 * 60 * 1000;

async function expectUnauthorized<T>(run: () => Promise<T>): Promise<void> {
  try {
    await run();
  } catch (error) {
    assert.instanceOf(error, HTTPResult);
    expect(error.getStatus()).to.equal(HTTP_UNAUTHORIZED);
    return;
  }
  expect.fail("Expected authentication to reject the token");
}

function validateAccess(token: string): Promise<User> {
  return internal.AuthUserValidator(internal.AuthUserAuthenticator(token));
}

describe("[unit] the access token of an agent connection", () => {
  let user: User;

  before(async () => {
    const model = GetModel(UserModel);
    const [id] = await model.insert({
      email: `${randomUUID()}@agent-token.test`,
      name: "Agent token test",
      authKey: randomUUID(),
      isValidated: true,
      owner: true,
      language: "en",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const created = await model.get(id);
    if (!created) throw new Error("Failed to create agent-token-test user");
    user = created;
  });

  after(async () => {
    if (user) await GetModel(UserModel).delete(user._id);
  });

  async function openConnection(expiresInMs: number): Promise<string> {
    const connectionId = randomUUID();
    const now = new Date();
    await GetModel(AgentConnectionModel).insert({
      _id: connectionId,
      userId: String(user._id),
      tenantId: TENANT_ID,
      clientId: randomUUID(),
      clientName: "Test agent",
      scope: "read",
      refreshTokenHash: randomUUID(),
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + expiresInMs),
    });
    return connectionId;
  }

  it("opens the DMS's routes while its connection lives, and stops once it is revoked (fails if the routes ignore the connection's state)", async () => {
    const connectionId = await openConnection(HOUR_MS);
    const { token } = generateAgentAccessToken(TENANT_ID, user, connectionId);
    expect(String((await validateAccess(token))._id)).to.equal(
      String(user._id),
    );
    await revokeAgentConnection(connectionId);
    await expectUnauthorized(() => validateAccess(token));
  });

  it("is refused for an expired connection, and for a tenant the connection does not name (fails if expiry or the tenant is not checked)", async () => {
    const expired = await openConnection(-1);
    await expectUnauthorized(() =>
      validateAccess(generateAgentAccessToken(TENANT_ID, user, expired).token),
    );
    const live = await openConnection(HOUR_MS);
    await expectUnauthorized(() =>
      validateAccess(
        generateAgentAccessToken("another-tenant", user, live).token,
      ),
    );
  });

  it("is never a refresh token (fails if the refresh route accepts the agent purpose)", async () => {
    const connectionId = await openConnection(HOUR_MS);
    const { token } = generateAgentAccessToken(TENANT_ID, user, connectionId);
    await expectUnauthorized(() => validateRefreshToken(token));
  });
});
