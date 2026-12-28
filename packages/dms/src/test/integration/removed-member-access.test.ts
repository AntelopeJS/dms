import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import {
  internal as resolverInternal,
  type PermissionsResolverInfo,
  RegisterPermissionsResolver,
} from "@antelopejs/interface-dms/permissions-resolver";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { removeTenantMember } from "../../pages/members";
import {
  authorizedClient,
  parseAuthBody,
  redeemSessionHandoff,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { parseBody } from "../helpers/parse-body";

const SECURITY = pageRoutePath("/settings/user/security");
const MEMBERS_TABLE = "/api/tables/members/list";
const CONFIRMATION = "/api/auth/member";
const OTHER_WORKSPACE = "removed-member-access";
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const NOT_A_MEMBER = "error.not_a_member";

const HandedOff = z.object({
  sessionHandoff: z.object({
    endpoint: z.string(),
    payload: z.object({ token: z.string() }),
  }),
});

const everyMemberReadsEverything: PermissionsResolverInfo = {
  id: "removed-member-access",
  resolver: () => new Set(["*"]),
  order: 0,
};

async function signOutOthers(client: AxiosInstance) {
  const response = await client.delete(`${SECURITY}/other-sessions`);
  return parseBody(HandedOff, response).sessionHandoff;
}

describe("[integration] access without a membership", () => {
  let user: RegisteredUser;
  let client: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    await registerUser({ owner: true });
    user = await registerUser();
    client = authorizedClient(user.accessToken);
  });

  const leaveWorkspace = () =>
    removeTenantMember(DEFAULT_TENANT_ID, user.userId);

  const becomeOwnerWithoutMembership = async () => {
    await leaveWorkspace();
    await GetModel(UserModel).update(user.userId, { owner: true });
    const membership = await GetModel(
      TenantMemberModel,
      DEFAULT_TENANT_ID,
    ).getByUser(user.userId);
    expect(membership).to.equal(undefined);
  };

  it("refuses a removed member what every member is granted (fails when a missing membership reads as a member without roles)", async () => {
    expect((await client.get(`${SECURITY}/sessions`)).status).to.equal(HTTP_OK);
    await leaveWorkspace();
    const response = await client.get(`${SECURITY}/sessions`);
    expect(response.status).to.equal(HTTP_FORBIDDEN);
    expect(JSON.stringify(response.data)).to.include(NOT_A_MEMBER);
  });

  it("refuses a removed member the pages open to every member", async () => {
    const layout = `${SECURITY}/pagelayout`;
    expect((await client.get(layout)).status).to.equal(HTTP_OK);
    await leaveWorkspace();
    expect((await client.get(layout)).status).to.equal(HTTP_FORBIDDEN);
  });

  describe("with a table a resolver opens to every caller", () => {
    before(() => RegisterPermissionsResolver(everyMemberReadsEverything));
    after(() =>
      resolverInternal.RegisterPermissionsResolver.unregister(
        everyMemberReadsEverything,
      ),
    );

    it("refuses a removed member the table (fails when the resolvers run for them)", async () => {
      expect((await client.get(MEMBERS_TABLE)).status).to.equal(HTTP_OK);
      await leaveWorkspace();
      const response = await client.get(MEMBERS_TABLE);
      expect(response.status).to.equal(HTTP_FORBIDDEN);
      expect(JSON.stringify(response.data)).to.include(NOT_A_MEMBER);
    });
  });

  it("confirms a member of the token's workspace, and no longer once removed from it (fails when another membership of theirs counts)", async () => {
    await applyTenantOwnership(
      GetModel(UserModel),
      user.userId,
      OTHER_WORKSPACE,
      { roleIds: [], isTenantOwner: false },
    );
    const switched = parseAuthBody(
      await client.post("/api/auth/switch-tenant", {
        refreshToken: user.refreshToken,
        tenantId: OTHER_WORKSPACE,
      }),
    );
    const inOther = authorizedClient(switched.access_token);
    const confirmed = await inOther.get(CONFIRMATION);
    expect(confirmed.status).to.equal(HTTP_OK);
    expect(confirmed.data).to.include({ _id: user.userId, email: user.email });
    expect(confirmed.data).to.not.have.any.keys("password", "authKey");

    await removeTenantMember(OTHER_WORKSPACE, user.userId);
    const refused = await inOther.get(CONFIRMATION);
    expect(refused.status).to.equal(HTTP_FORBIDDEN);
    expect(JSON.stringify(refused.data)).to.include(NOT_A_MEMBER);
  });

  it("refuses a removed member the trade of a session handoff", async () => {
    const handoff = await signOutOthers(client);
    await leaveWorkspace();
    const response = await redeemSessionHandoff(handoff);
    expect(response.status).to.equal(HTTP_FORBIDDEN);
    expect(JSON.stringify(response.data)).to.include(NOT_A_MEMBER);
  });

  it("keeps all of it for a platform owner without a membership", async () => {
    await becomeOwnerWithoutMembership();
    for (const url of [
      `${SECURITY}/sessions`,
      `${SECURITY}/pagelayout`,
      MEMBERS_TABLE,
      CONFIRMATION,
    ]) {
      expect((await client.get(url)).status, url).to.equal(HTTP_OK);
    }
    const handoff = await signOutOthers(client);
    const response = await redeemSessionHandoff(handoff);
    expect(response.status).to.equal(HTTP_OK);
  });
});
