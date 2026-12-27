import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import {
  GetModel,
  RegisterSchema,
} from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../../../implementations/dms/tenant-access";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import type { User } from "@antelopejs/interface-dms/auth/db";
import {
  authorizeAction,
  GATE_BYPASSABLE_ACTIONS,
} from "@antelopejs/interface-dms/base/table-view/internal/auth";
import {
  TableViewMeta,
  type TableViewOptions,
} from "@antelopejs/interface-dms/base/table-view";
import { denyingTenantGate } from "../../../helpers/page-access";
import { httpRejectionOf } from "../../../helpers/http-rejection";
import { StampedTableViewBuilder } from "../../../helpers/stamped-table-view-builder";
import { userFixture } from "../../../helpers/user-fixture";

const DENIED_TENANT = "tv-gate-denied-tenant";
const ALLOWED_TENANT = "tv-gate-allowed-tenant";
const SUSPENDED_CODE = "tv-gate.suspended";
const LIST_ACTION = "list";
const READ_ACTIONS = ["view", "list", "select"];

const WRITE_ACTIONS = ["add", "edit", "delete", "archive", "restore", "export"];
const PERMISSION_ID = "tv-gate.invoices";
const HTTP_FORBIDDEN = 403;

function userWithId(id: string): User {
  return userFixture({ _id: id });
}

const MEMBER = userWithId("tv-gate-member");

const undeclaredRefusal = (actionId: string) => ({
  message: "$dms.refusals.permissions.action_declares_no_permission",
  params: { actionId },
});

const gateInfo = denyingTenantGate("tv-gate", DENIED_TENANT, SUSPENDED_CODE);

function tableViewController(options: TableViewOptions, permissionId?: string) {
  class Controller {}
  const meta = GetMetadata(Controller, TableViewMeta);
  meta.setOptions(options);
  if (options.bypassTenantAccessGate) {
    meta.setBypassTenantAccessGate();
  }
  if (permissionId) {
    meta.addComponentBuilder(
      new StampedTableViewBuilder(
        Object.fromEntries(
          [LIST_ACTION, ...READ_ACTIONS, ...WRITE_ACTIONS].map((actionId) => [
            actionId,
            permissionId,
          ]),
        ),
      ),
    );
  }
  return Controller;
}

function tableViewInstance(options: TableViewOptions, permissionId?: string) {
  return new (tableViewController(options, permissionId))();
}

function registerFlaggedActionCases(): void {
  it("keeps refusing an unflagged table view while the gate denies the tenant", async () => {
    const error = await httpRejectionOf(
      authorizeAction(
        tableViewInstance({}),
        LIST_ACTION,
        MEMBER,
        DENIED_TENANT,
      ),
    );
    expect(error.getStatus()).to.equal(HTTP_FORBIDDEN);
    expect(error.getBody()).to.equal(SUSPENDED_CODE);
  });

  it("serves a flagged table view's stamped action while the gate denies the tenant", async () => {
    const granted = userWithId("tv-gate-stamped-member");
    const [roleId] = await GetModel(RoleModel, DENIED_TENANT).insert({
      name: "tv-gate-stamped",
      permissions: [PERMISSION_ID],
    });
    await GetModel(TenantMemberModel, DENIED_TENANT).insert({
      userId: granted._id,
      roleIds: [roleId],
      isTenantOwner: false,
      invitedBy: null,
    });

    const permissions = await authorizeAction(
      tableViewInstance({ bypassTenantAccessGate: true }, PERMISSION_ID),
      LIST_ACTION,
      granted,
      DENIED_TENANT,
    );
    expect([...(permissions ?? [])]).to.include(PERMISSION_ID);
  });

  it("re-gates an unstamped action of a flagged table view", async () => {
    const error = await httpRejectionOf(
      authorizeAction(
        tableViewInstance({ bypassTenantAccessGate: true }),
        LIST_ACTION,
        MEMBER,
        DENIED_TENANT,
      ),
    );
    expect(error.getStatus()).to.equal(HTTP_FORBIDDEN);
    expect(error.getBody()).to.equal(SUSPENDED_CODE);
  });

  it("leaves an unstamped action of a flagged table view to the permission check for an allowed tenant", async () => {
    const error = await httpRejectionOf(
      authorizeAction(
        tableViewInstance({ bypassTenantAccessGate: true }),
        LIST_ACTION,
        MEMBER,
        ALLOWED_TENANT,
      ),
    );
    expect(JSON.parse(String(error.getBody()))).to.deep.equal(
      undeclaredRefusal(LIST_ACTION),
    );
  });
}

function registerFlaggedAccessCases(): void {
  for (const writeAction of WRITE_ACTIONS) {
    it(`re-gates the "${writeAction}" action of a flagged table view`, async () => {
      const error = await httpRejectionOf(
        authorizeAction(
          tableViewInstance({ bypassTenantAccessGate: true }, PERMISSION_ID),
          writeAction,
          MEMBER,
          DENIED_TENANT,
        ),
      );
      expect(error.getStatus()).to.equal(HTTP_FORBIDDEN);
      expect(error.getBody()).to.equal(SUSPENDED_CODE);
    });
  }

  for (const readAction of READ_ACTIONS) {
    it(`serves the "${readAction}" action of a flagged table view`, async () => {
      const granted = userWithId(`tv-gate-${readAction}-member`);
      const [roleId] = await GetModel(RoleModel, DENIED_TENANT).insert({
        name: `tv-gate-${readAction}`,
        permissions: [PERMISSION_ID],
      });
      await GetModel(TenantMemberModel, DENIED_TENANT).insert({
        userId: granted._id,
        roleIds: [roleId],
        isTenantOwner: false,
        invitedBy: null,
      });

      const permissions = await authorizeAction(
        tableViewInstance({ bypassTenantAccessGate: true }, PERMISSION_ID),
        readAction,
        granted,
        DENIED_TENANT,
      );
      expect([...(permissions ?? [])]).to.include(PERMISSION_ID);
    });
  }

  it("leaves the writes of a flagged table view to the permission check for an allowed tenant", async () => {
    const error = await httpRejectionOf(
      authorizeAction(
        tableViewInstance({ bypassTenantAccessGate: true }),
        "delete",
        MEMBER,
        ALLOWED_TENANT,
      ),
    );
    expect(JSON.parse(String(error.getBody()))).to.deep.equal(
      undeclaredRefusal("delete"),
    );
  });
}

function registerBypassCases(): void {
  it("still refuses a caller missing the action permission under bypass", async () => {
    const error = await httpRejectionOf(
      authorizeAction(
        tableViewInstance({ bypassTenantAccessGate: true }, PERMISSION_ID),
        LIST_ACTION,
        MEMBER,
        DENIED_TENANT,
      ),
    );
    expect(error.getStatus()).to.equal(HTTP_FORBIDDEN);
    expect(JSON.parse(String(error.getBody()))).to.deep.equal({
      message: "$dms.refusals.permissions.missing_permission",
      params: { permissionId: PERMISSION_ID },
    });
  });

  it("grants a permitted caller its permission set under bypass", async () => {
    const granted = userWithId("tv-gate-granted-member");
    const [roleId] = await GetModel(RoleModel, DENIED_TENANT).insert({
      name: "tv-gate-billing",
      permissions: [PERMISSION_ID],
    });
    await GetModel(TenantMemberModel, DENIED_TENANT).insert({
      userId: granted._id,
      roleIds: [roleId],
      isTenantOwner: false,
      invitedBy: null,
    });

    const permissions = await authorizeAction(
      tableViewInstance({ bypassTenantAccessGate: true }, PERMISSION_ID),
      LIST_ACTION,
      granted,
      DENIED_TENANT,
    );
    expect([...(permissions ?? [])]).to.include(PERMISSION_ID);
  });

  it("leaves an allowed tenant to the permission check on an unflagged table view", async () => {
    const error = await httpRejectionOf(
      authorizeAction(
        tableViewInstance({}),
        LIST_ACTION,
        MEMBER,
        ALLOWED_TENANT,
      ),
    );
    expect(JSON.parse(String(error.getBody()))).to.deep.equal(
      undeclaredRefusal(LIST_ACTION),
    );
  });

  it("keeps the bypass when a later registration omits the flag", async () => {
    const granted = userWithId("tv-gate-latch-member");
    const [roleId] = await GetModel(RoleModel, DENIED_TENANT).insert({
      name: "tv-gate-latch",
      permissions: [PERMISSION_ID],
    });
    await GetModel(TenantMemberModel, DENIED_TENANT).insert({
      userId: granted._id,
      roleIds: [roleId],
      isTenantOwner: false,
      invitedBy: null,
    });

    const Controller = tableViewController(
      { bypassTenantAccessGate: true },
      PERMISSION_ID,
    );
    const instance = new Controller();
    GetMetadata(Controller, TableViewMeta).setOptions({});

    const permissions = await authorizeAction(
      instance,
      LIST_ACTION,
      granted,
      DENIED_TENANT,
    );
    expect([...(permissions ?? [])]).to.include(PERMISSION_ID);
  });

  it("opens the gate to reads only", () => {
    expect([...GATE_BYPASSABLE_ACTIONS].sort()).to.deep.equal(
      [...READ_ACTIONS].sort(),
    );
    for (const writeAction of WRITE_ACTIONS) {
      expect(GATE_BYPASSABLE_ACTIONS).to.not.include(writeAction);
    }
  });

  it("reports a controller mounted both with and without the flag", () => {
    class Controller {}
    const meta = GetMetadata(Controller, TableViewMeta);

    meta.recordGateBypassRegistration(false);
    expect(meta.hasMixedGateBypassRegistrations).to.equal(false);
    meta.recordGateBypassRegistration(true);

    expect(meta.hasMixedGateBypassRegistrations).to.equal(true);
  });
}

describe("[unit] interfaces/dms-base/table-view — bypassTenantAccessGate", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);

    await RegisterSchema(TENANT_SCHEMA_NAME);
    for (const tenantId of [DENIED_TENANT, ALLOWED_TENANT]) {
      await GetModel(TenantMemberModel, tenantId).insert({
        userId: MEMBER._id,
        roleIds: [],
        isTenantOwner: false,
        invitedBy: null,
      });
    }

    tenantAccessInterface.RegisterTenantAccessGate(gateInfo);
  });

  after(() => {
    tenantAccessInterface.internal.RegisterTenantAccessGate.unregister(
      gateInfo,
    );
  });

  registerFlaggedActionCases();
  registerFlaggedAccessCases();
  registerBypassCases();
});
