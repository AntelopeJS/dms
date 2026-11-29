import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db/models";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import {
  type Permission,
  RegisterPermission,
  UnregisterPermission,
} from "@antelopejs/interface-dms/permissions";
import {
  DeclareRoles,
  internal as rolesInternal,
  type RoleDeclaration,
} from "@antelopejs/interface-dms/roles";
import { ProvisionTenant } from "@antelopejs/interface-dms/tenant-provisioning";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { syncDeclaredRoles } from "../../declared-roles";
import { declaredRoleId } from "../../declared-roles/provision";
import type { RolesOverview } from "../../pages/settings/users/role-editor";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const ROLES = pageRoutePath("/settings/workspace/roles");
const ROLES_TABLE = "/api/tables/roles";
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const NEW_TENANT = "declared-roles-new";

const PERMISSIONS: Permission[] = [
  { id: "drt", title: "Stock", access: "read" },
  { id: "drt.items", title: "Items", access: "read" },
  { id: "drt.items.table", title: "Table", access: "read" },
  { id: "drt.items.table.list", title: "List", access: "read" },
  {
    id: "drt.items.table.edit",
    title: "Edit",
    access: "write",
    dependencies: ["drt.items.table.list"],
  },
];
const ADDED_PAGE: Permission = {
  id: "drt.moves",
  title: "Moves",
  access: "read",
};
const ADDED_LATER: Permission = {
  id: "drt.audit",
  title: "Audit",
  access: "read",
};

const READERS: RoleDeclaration = {
  key: "drt-readers",
  name: "Stock readers",
  description: "Looks at the stock and changes nothing.",
  grants: [{ pattern: "drt.**", access: "read" }],
};
const EDITORS: RoleDeclaration = {
  key: "drt-editors",
  name: "Stock editors",
  grants: [{ pattern: "drt.items.table.edit", access: "write" }],
};
const AUDITORS: RoleDeclaration = {
  key: "drt-auditors",
  name: "Auditors",
  grants: [{ pattern: "drt.**", access: "read" }],
};

const readersId = declaredRoleId(DEFAULT_TENANT_ID, READERS.key);
const editorsId = declaredRoleId(DEFAULT_TENANT_ID, EDITORS.key);

const storedRole = (roleId: string, tenantId = DEFAULT_TENANT_ID) =>
  GetModel(RoleModel, tenantId).get(roleId);

async function outcomes(tenantId = DEFAULT_TENANT_ID) {
  return Object.fromEntries(
    (await syncDeclaredRoles(tenantId)).map(({ key, outcome }) => [
      key,
      outcome,
    ]),
  );
}

describe("[integration] roles declared from code", () => {
  let owner: AxiosInstance;
  const registered: string[] = [];
  const register = (permission: Permission) => {
    RegisterPermission(permission.id, permission);
    registered.push(permission.id);
  };

  before(async () => {
    await resetDatabase();
    owner = authorizedClient((await registerUser({ owner: true })).accessToken);
    for (const permission of PERMISSIONS) register(permission);
    DeclareRoles([READERS, EDITORS]);
  });

  after(() => {
    for (const key of [READERS.key, EDITORS.key, AUDITORS.key])
      rolesInternal.DeclareRole.unregister(key);
    for (const id of registered) UnregisterPermission(id);
  });

  it("creates the declared roles, with the reads a read grant picks and what each needs", async () => {
    await syncDeclaredRoles(DEFAULT_TENANT_ID);

    const readers = await storedRole(readersId);
    expect(readers?.name).to.equal(READERS.name);
    expect(readers?.description).to.equal(READERS.description);
    expect(readers?.permissions).to.have.members([
      "drt",
      "drt.items",
      "drt.items.table",
      "drt.items.table.list",
    ]);
    expect((await storedRole(editorsId))?.permissions).to.have.members([
      "drt",
      "drt.items",
      "drt.items.table",
      "drt.items.table.list",
      "drt.items.table.edit",
    ]);
    expect(await outcomes()).to.deep.equal({
      [READERS.key]: "kept",
      [EDITORS.key]: "kept",
    });
  });

  it("brings a role still as written up to a page registered since", async () => {
    register(ADDED_PAGE);

    await syncDeclaredRoles(DEFAULT_TENANT_ID);

    expect((await storedRole(readersId))?.permissions).to.include(
      ADDED_PAGE.id,
    );
  });

  it("leaves a role an administrator edited as they left it", async () => {
    const edited = await owner.put(`${ROLES}/${readersId}`, {
      name: "Read only",
      description: "",
      permissions: ["drt.items.table.list"],
    });
    expect(edited.status, JSON.stringify(edited.data)).to.be.oneOf([
      HTTP_OK,
      HTTP_NO_CONTENT,
    ]);
    register(ADDED_LATER);

    expect((await outcomes())[READERS.key]).to.equal("edited");
    const readers = await storedRole(readersId);
    expect(readers?.name).to.equal("Read only");
    expect(readers?.permissions).to.not.include(ADDED_LATER.id);
  });

  it("does not make again a role an administrator deleted", async () => {
    const deleted = await owner.delete(`${ROLES_TABLE}/delete`, {
      params: { id: editorsId },
    });
    expect(deleted.status, JSON.stringify(deleted.data)).to.be.oneOf([
      HTTP_OK,
      HTTP_NO_CONTENT,
    ]);

    expect((await outcomes())[EDITORS.key]).to.equal("deleted");
    expect(await storedRole(editorsId)).to.equal(undefined);
  });

  it("leaves a role of the declared name that an administrator made", async () => {
    const created = await owner.post<{ id: string }>(`${ROLES}/create`, {
      name: AUDITORS.name,
      permissions: [],
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    DeclareRoles([AUDITORS]);

    expect((await outcomes())[AUDITORS.key]).to.equal("taken");
    expect((await storedRole(created.data.id))?.permissions).to.deep.equal([]);
    expect(
      await storedRole(declaredRoleId(DEFAULT_TENANT_ID, AUDITORS.key)),
    ).to.equal(undefined);
  });

  it("marks the declared roles in the roles editor, edited ones included", async () => {
    const response = await owner.get<RolesOverview>(`${ROLES}/overview`);
    expect(response.status).to.equal(HTTP_OK);
    const declared = Object.fromEntries(
      response.data.roles.map((role) => [role.name, role.declared]),
    );
    expect(declared).to.deep.equal({ "Read only": true, Auditors: false });
  });

  it("gives a tenant its declared roles as it is provisioned", async () => {
    await ProvisionTenant({ tenantId: NEW_TENANT, extras: {} });

    const readers = await storedRole(
      declaredRoleId(NEW_TENANT, READERS.key),
      NEW_TENANT,
    );
    expect(readers?.name).to.equal(READERS.name);
    expect(readers?.permissions).to.include.members([
      ADDED_PAGE.id,
      ADDED_LATER.id,
    ]);
  });
});
