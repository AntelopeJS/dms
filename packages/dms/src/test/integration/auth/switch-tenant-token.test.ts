import { GetModel } from "@antelopejs/interface-database-decorators";
import { validateRefreshToken } from "@antelopejs/interface-dms/auth";
import {
  isCurrentRefreshToken,
  SessionModel,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import { expect } from "chai";
import { parseAuthBody, registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { createClient } from "../../helpers/http";

const WORKSPACE = "switch-tenant-token";
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const PAST_GRACE_MS = 60_000;
const SWITCHES_AT_ONCE = 5;

const switchTenant = (refreshToken: string) =>
  createClient().post("/api/auth/switch-tenant", {
    refreshToken,
    tenantId: WORKSPACE,
  });
const refresh = (token: string) =>
  createClient().post("/api/auth/refresh", { token });

async function sessionOf(refreshToken: string) {
  const { sessionId } = await validateRefreshToken(refreshToken);
  if (!sessionId) throw new Error("the refresh token names no session");
  const session = await GetModel(SessionModel).get(sessionId);
  return { sessionId, session };
}

/** Moves the last exchange of the session out of the grace window. */
async function endGrace(refreshToken: string): Promise<void> {
  const { sessionId } = await sessionOf(refreshToken);
  await GetModel(SessionModel).update(sessionId, {
    refreshTokenRotatedAt: new Date(Date.now() - PAST_GRACE_MS),
  });
}

/** Lets the membership checks of `count` switches pass together. */
function meetAtMembershipCheck(count: number) {
  const original = Object.getOwnPropertyDescriptor(
    TenantMemberModel.prototype,
    "getByUser",
  );
  if (!original) throw new Error("TenantMemberModel has no getByUser method");
  const met = Promise.withResolvers<void>();
  let arrived = 0;
  TenantMemberModel.prototype.getByUser = async function (
    this: TenantMemberModel,
    userId: string,
  ) {
    const members = await this.getAll();
    arrived += 1;
    if (arrived === count) met.resolve();
    await met.promise;
    return members.find((member) => member.userId === userId);
  };
  return () => {
    Object.defineProperty(TenantMemberModel.prototype, "getByUser", original);
  };
}

describe("[integration] auth/switch-tenant and the refresh token", () => {
  let token: string;

  beforeEach(async () => {
    await resetDatabase();
    const user = await registerUser();
    token = user.refreshToken;
    await applyTenantOwnership(GetModel(UserModel), user.userId, WORKSPACE, {
      roleIds: [],
      isTenantOwner: false,
    });
  });

  it("takes the same token once, whatever comes at once", async () => {
    const restore = meetAtMembershipCheck(SWITCHES_AT_ONCE);
    const answers = await Promise.all(
      Array.from({ length: SWITCHES_AT_ONCE }, () => switchTenant(token)),
    ).finally(restore);

    const accepted = answers.filter(({ status }) => status === HTTP_OK);
    expect(accepted).to.have.length(1);
    const { refresh_token: kept } = parseAuthBody(accepted[0]);
    const { session } = await sessionOf(kept);
    expect(session && isCurrentRefreshToken(session, kept)).to.equal(true);
  });

  it("leaves the token of a refresh that came first alone", async () => {
    const renewed = parseAuthBody(await refresh(token)).refresh_token;

    expect((await switchTenant(token)).status).to.equal(HTTP_UNAUTHORIZED);

    expect((await refresh(renewed)).status).to.equal(HTTP_OK);
  });

  it("hands the token of the new workspace to no holder of the earlier one", async () => {
    const switched = parseAuthBody(await switchTenant(token)).refresh_token;

    expect((await refresh(token)).status).to.equal(HTTP_UNAUTHORIZED);

    expect((await refresh(switched)).status).to.equal(HTTP_OK);
  });

  it("ends the session when an earlier token comes back later", async () => {
    const renewed = parseAuthBody(await refresh(token)).refresh_token;
    await endGrace(renewed);

    expect((await switchTenant(token)).status).to.equal(HTTP_UNAUTHORIZED);

    expect((await refresh(renewed)).status).to.equal(HTTP_UNAUTHORIZED);
  });
});
