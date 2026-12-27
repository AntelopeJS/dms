import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import type { Role } from "@antelopejs/interface-dms/db";
import { RoleModel } from "@antelopejs/interface-dms/db/models";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import type { CreatedRole } from "../../pages";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { type BodyResponse, parseBody } from "../helpers/parse-body";
import { pageRoutePath } from "@antelopejs/interface-dms/page";

const ROLES = pageRoutePath("/settings/workspace/roles");
const ROLES_TABLE = "/api/tables/roles";
const ROLES_PAGE = "settings.workspace.roles";
const ROLES_TABLE_COMPONENT = `${ROLES_PAGE}.table`;
const LIST_ACTION = `${ROLES_TABLE_COMPONENT}.list`;
const DELETE_ACTION = `${ROLES_TABLE_COMPONENT}.delete`;
const EDIT_ACTION = `${ROLES_TABLE_COMPONENT}.edit`;
const VIEW_ACTION = `${ROLES_TABLE_COMPONENT}.view`;
const DELETE_ANCESTORS = [
  ROLES_TABLE_COMPONENT,
  ROLES_PAGE,
  "settings.workspace",
  "settings",
];
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const ID_LENGTH = 256;
const ROLE_PERMISSIONS = 5000;

const CreatedRoleBody = z.object({
  id: z.string(),
}) satisfies z.ZodType<CreatedRole>;

function createdRoleId(response: BodyResponse): string {
  return parseBody(CreatedRoleBody, response).id;
}

async function storedPermissions(roleId: string): Promise<string[]> {
  const role = await GetModel(RoleModel, DEFAULT_TENANT_ID).get(roleId);
  return role?.permissions ?? [];
}

async function memberHolding(permissions: string[]): Promise<AxiosInstance> {
  const [roleId] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
    name: `Holds ${permissions.join(", ")}`,
    permissions,
  });
  const member = await registerUser({ roles_ids: [roleId] });
  return authorizedClient(member.accessToken);
}

describe("[integration] role permissions and their ancestors", () => {
  let owner: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    owner = authorizedClient((await registerUser({ owner: true })).accessToken);
  });

  it("stores a created role with every id its permissions sit under", async () => {
    const created = await owner.post(`${ROLES}/create`, {
      name: "Deletes roles",
      permissions: [DELETE_ACTION],
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);

    expect(await storedPermissions(createdRoleId(created))).to.have.members([
      DELETE_ACTION,
      LIST_ACTION,
      ...DELETE_ANCESTORS,
    ]);
  });

  it("stores an updated role with every id its permissions sit under", async () => {
    const created = await owner.post(`${ROLES}/create`, { name: "Empty" });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);

    const updated = await owner.put(`${ROLES}/${createdRoleId(created)}`, {
      name: "Empty",
      permissions: [DELETE_ACTION],
    });
    expect(updated.status, JSON.stringify(updated.data)).to.be.oneOf([
      HTTP_OK,
      HTTP_NO_CONTENT,
    ]);

    expect(await storedPermissions(createdRoleId(created))).to.have.members([
      DELETE_ACTION,
      LIST_ACTION,
      ...DELETE_ANCESTORS,
    ]);
  });

  it("completes the permissions written through the roles table routes", async () => {
    const created = await owner.post(`${ROLES_TABLE}/new`, {
      name: "Written through the table",
      permissions: [DELETE_ACTION],
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);

    const role = await GetModel(RoleModel, DEFAULT_TENANT_ID).getByName(
      "Written through the table",
    );
    expect(role?.permissions).to.have.members([
      DELETE_ACTION,
      LIST_ACTION,
      ...DELETE_ANCESTORS,
    ]);
  });

  it("stores a table's edit with its view, whichever route saved it", async () => {
    const created = await owner.post(`${ROLES}/create`, {
      name: "Edits roles",
      permissions: [EDIT_ACTION],
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    expect(await storedPermissions(createdRoleId(created))).to.include.members([
      EDIT_ACTION,
      VIEW_ACTION,
      ...DELETE_ANCESTORS,
    ]);

    const emptied = await owner.post(`${ROLES}/create`, { name: "Empty" });
    const updated = await owner.put(`${ROLES}/${createdRoleId(emptied)}`, {
      name: "Empty",
      permissions: [EDIT_ACTION],
    });
    expect(updated.status, JSON.stringify(updated.data)).to.be.oneOf([
      HTTP_OK,
      HTTP_NO_CONTENT,
    ]);
    expect(await storedPermissions(createdRoleId(emptied))).to.include(
      VIEW_ACTION,
    );

    const written = await owner.post(`${ROLES_TABLE}/new`, {
      name: "Edits through the table",
      permissions: [EDIT_ACTION],
    });
    expect(written.status, JSON.stringify(written.data)).to.equal(HTTP_OK);
    const role = await GetModel(RoleModel, DEFAULT_TENANT_ID).getByName(
      "Edits through the table",
    );
    expect(role?.permissions).to.include(VIEW_ACTION);
  });

  it("lets a role saved with a table's edit load the row its form edits", async () => {
    const created = await owner.post(`${ROLES}/create`, {
      name: "Edits roles",
      permissions: [EDIT_ACTION],
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    const member = authorizedClient(
      (await registerUser({ roles_ids: [createdRoleId(created)] })).accessToken,
    );

    const row = await member.get(`${ROLES_TABLE}/get`, {
      params: { id: createdRoleId(created) },
    });
    expect(row.status, JSON.stringify(row.data)).to.equal(HTTP_OK);
    expect(row.data).to.include({ name: "Edits roles" });
  });

  it("refuses an action to a stored role missing the ids it sits under", async () => {
    const member = await memberHolding([LIST_ACTION]);

    const overview = await member.get(`${ROLES}/overview`);
    expect(overview.status).to.equal(HTTP_FORBIDDEN);
    const list = await member.get(`${ROLES_TABLE}/list`);
    expect(list.status).to.equal(HTTP_FORBIDDEN);
  });

  it("grants the action once the role holds the ids it sits under", async () => {
    const member = await memberHolding([
      LIST_ACTION,
      ROLES_TABLE_COMPONENT,
      ROLES_PAGE,
      "settings.workspace",
      "settings",
    ]);

    const overview = await member.get(`${ROLES}/overview`);
    expect(overview.status, JSON.stringify(overview.data)).to.equal(HTTP_OK);
    const list = await member.get(`${ROLES_TABLE}/list`);
    expect(list.status, JSON.stringify(list.data)).to.equal(HTTP_OK);
  });
});

describe("[integration] the permissions a role is saved with", () => {
  let owner: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    owner = authorizedClient((await registerUser({ owner: true })).accessToken);
  });

  const emptyRole = async () =>
    createdRoleId(
      await owner.post(`${ROLES}/create`, { name: `Empty ${randomUUID()}` }),
    );
  type RoleWrite = Pick<Role, "name" | "permissions">;
  const writes = {
    "the editor's create": async (role: RoleWrite) =>
      owner.post(`${ROLES}/create`, role),
    "the editor's update": async (role: RoleWrite) =>
      owner.put(`${ROLES}/${await emptyRole()}`, role),
    "the table's new": async (role: RoleWrite) =>
      owner.post(`${ROLES_TABLE}/new`, role),
    "the table's edit": async (role: RoleWrite) =>
      owner.put(`${ROLES_TABLE}/edit`, role, {
        params: { id: await emptyRole() },
      }),
  };
  for (const [route, write] of Object.entries(writes)) {
    it(`takes ${ROLE_PERMISSIONS} ids of ${ID_LENGTH} characters at most through ${route} (fails on a route that expands an id of any length)`, async () => {
      const longest = "a.".repeat(ID_LENGTH / 2 - 1).padEnd(ID_LENGTH, "a");
      const ids = Array.from({ length: ROLE_PERMISSIONS }, (_, at) => `x${at}`);
      const statusOf = async (permissions: string[]) =>
        (await write({ name: randomUUID(), permissions })).status;

      expect(await statusOf([longest])).to.be.oneOf([HTTP_OK, HTTP_NO_CONTENT]);
      expect(await statusOf([`${longest}a`])).to.equal(HTTP_BAD_REQUEST);
      expect(await statusOf([...ids, "x"])).to.equal(HTTP_BAD_REQUEST);
    });
  }
});

describe("[integration] role names in the roles table", () => {
  let owner: AxiosInstance;
  let editor: string;

  beforeEach(async () => {
    await resetDatabase();
    owner = authorizedClient((await registerUser({ owner: true })).accessToken);
    const roles = GetModel(RoleModel, DEFAULT_TENANT_ID);
    [editor] = await roles.insert([
      { name: "Editor", permissions: [] },
      { name: "Reader", permissions: [] },
    ]);
  });

  const rename = (name: string) =>
    owner.put(`${ROLES_TABLE}/edit`, { name }, { params: { id: editor } });

  it("refuses the name of another role, as the roles editor does (fails when only the editor checks it)", async () => {
    const added = await owner.post(`${ROLES_TABLE}/new`, {
      name: "Reader",
      permissions: [],
    });

    expect(added.status).to.equal(HTTP_CONFLICT);
    expect((await rename("Reader")).status).to.equal(HTTP_CONFLICT);
  });

  it("lets a role keep its own name (fails when the role itself counts as another)", async () => {
    const kept = await rename("Editor");
    expect(kept.status, JSON.stringify(kept.data)).to.equal(HTTP_OK);
  });
});
