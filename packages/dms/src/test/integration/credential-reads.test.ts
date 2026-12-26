import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance, AxiosResponse } from "axios";
import { expect } from "chai";
import {
  SESSIONS_TABLE_NAME,
  USERS_TABLE_NAME,
} from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import {
  authorizedClient,
  registerUser,
  type RegisteredUser,
  welcomeStored,
} from "../helpers/auth";
import { databaseReads } from "../helpers/database-reads";
import { resetDatabase } from "../helpers/db";

const MEMBERS_PAGE = "/settings/workspace/members";
const ROLES_TABLE = "/api/tables/roles";
const MEMBERS_TABLE = "/api/tables/members";
const HTTP_REFUSED = 400;

type Request = () => Promise<AxiosResponse<unknown>>;

async function insertRole(name: string): Promise<string> {
  const [id] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
    name,
    permissions: [],
  });
  return id;
}

describe("[integration] the credential of one request", () => {
  let owner: RegisteredUser;
  let client: AxiosInstance;

  before(async () => {
    await resetDatabase();
    owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
    await welcomeStored(owner.userId);
  });

  async function credentialReads(request: Request) {
    const reads = await databaseReads(async () => {
      const { status, data } = await request();
      expect(status, JSON.stringify(data)).to.be.below(HTTP_REFUSED);
    });
    return {
      user: reads.filter(
        ({ table, commandJson }) =>
          table === USERS_TABLE_NAME && commandJson.includes(owner.userId),
      ).length,
      session: reads.filter(({ table }) => table === SESSIONS_TABLE_NAME)
        .length,
    };
  }

  async function expectOneCheckEach(
    requests: Record<string, Request>,
  ): Promise<void> {
    const counted: Record<string, { user: number; session: number }> = {};
    for (const [name, request] of Object.entries(requests)) {
      counted[name] = await credentialReads(request);
    }
    expect(counted).to.deep.equal(
      Object.fromEntries(
        Object.keys(requests).map((name) => [name, { user: 1, session: 1 }]),
      ),
    );
  }

  it("is checked once on a page's own routes (fails when the page's guard and the route's each read the user)", async () => {
    await expectOneCheckEach({
      "audit log": () =>
        client.get(pageRoutePath("/settings/workspace/audit", "/events")),
      "roles of an invitation": () =>
        client.get(
          pageRoutePath("/settings/workspace/invites", "/role-options"),
        ),
      "roles of a member": () =>
        client.get(pageRoutePath(MEMBERS_PAGE, "/role-options")),
      "roles of an invite form": () =>
        client.get(pageRoutePath(MEMBERS_PAGE, "/invite/roles")),
    });
  });

  it("is checked once on the reads of a table (fails when the workspace's model and the route each read the user)", async () => {
    const role = await insertRole("Read");
    await expectOneCheckEach({
      list: () => client.get(`${ROLES_TABLE}/list`),
      select: () => client.get(`${ROLES_TABLE}/select`),
      count: () => client.get(`${ROLES_TABLE}/count`),
      get: () => client.get(`${ROLES_TABLE}/get`, { params: { id: role } }),
      export: () => client.get(`${ROLES_TABLE}/export/start`),
      members: () => client.get(`${MEMBERS_TABLE}/list`),
      invitations: () => client.get("/api/tables/admin-invites/list"),
    });
  });

  it("is checked once on the writes of a table (fails when a guard reads the user again to name who writes)", async () => {
    const edited = await insertRole("Edited");
    const deleted = await insertRole("Deleted");
    const other = await registerUser({ roles_ids: [edited] });
    await welcomeStored(other.userId);
    const member = await GetModel(
      TenantMemberModel,
      DEFAULT_TENANT_ID,
    ).getByUser(other.userId);
    const memberId = { params: { id: member?._id } };
    await expectOneCheckEach({
      new: () =>
        client.post(`${ROLES_TABLE}/new`, { name: "New", permissions: [] }),
      edit: () =>
        client.put(
          `${ROLES_TABLE}/edit`,
          { name: "Renamed", permissions: [] },
          { params: { id: edited } },
        ),
      delete: () =>
        client.delete(`${ROLES_TABLE}/delete`, {
          params: { id: deleted },
          data: { reassignTo: null },
        }),
      "edit a member": () =>
        client.put(`${MEMBERS_TABLE}/edit`, { roleIds: [] }, memberId),
      "remove a member": () =>
        client.delete(`${MEMBERS_TABLE}/delete`, memberId),
    });
  });
});
