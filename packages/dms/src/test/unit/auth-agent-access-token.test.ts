import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
import { expect } from "chai";
import { AgentConnectionModel } from "../../db/models";
import {
  generateMemberAccessToken,
  internal,
  validateRefreshToken,
} from "../../implementations/dms-auth";
import { revokeAgentConnection } from "../../implementations/dms-auth/services";
import { expectUnauthorized, insertTokenUser } from "../helpers/forged-tokens";

const TENANT_ID = "agent-token-test-tenant";
const HOUR_MS = 60 * 60 * 1000;

/** The token the data tools sign for a connection's member, in `tenantId`. */
function connectionToken(
  user: User,
  tenantId: string,
  connectionId: string,
): string {
  return generateMemberAccessToken({
    user,
    tenantId,
    scope: "read",
    binding: { kind: "connection", connectionId },
  }).token;
}

function validateAccess(token: string): Promise<User> {
  return internal.AuthUserValidator(internal.AuthUserAuthenticator(token));
}

describe("[unit] the access token of an agent connection", () => {
  let user: User;

  before(async () => {
    user = await insertTokenUser();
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
    const token = connectionToken(user, TENANT_ID, connectionId);
    expect(String((await validateAccess(token))._id)).to.equal(
      String(user._id),
    );
    await revokeAgentConnection(connectionId);
    await expectUnauthorized(() => validateAccess(token));
  });

  it("is refused for an expired connection, and for a tenant the connection does not name (fails if expiry or the tenant is not checked)", async () => {
    const expired = await openConnection(-1);
    await expectUnauthorized(() =>
      validateAccess(connectionToken(user, TENANT_ID, expired)),
    );
    const live = await openConnection(HOUR_MS);
    await expectUnauthorized(() =>
      validateAccess(connectionToken(user, "another-tenant", live)),
    );
  });

  it("is never a refresh token (fails if the refresh route accepts the agent purpose)", async () => {
    const connectionId = await openConnection(HOUR_MS);
    const token = connectionToken(user, TENANT_ID, connectionId);
    await expectUnauthorized(() => validateRefreshToken(token));
  });
});
