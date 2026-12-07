import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { AI_READ_PERMISSION_ID } from "@antelopejs/interface-dms/ai";
import { RoleModel, TenantModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { grantAiReadToExistingRoles } from "../../../ai/read-grant";
import { SystemStateModel, systemStateTableName } from "../../../db";
import { unsetRawField } from "../../helpers/db";

const PERMISSIONS = ["page.one", "page.two"];

async function seedRole(tenantId: string, permissions: string[]) {
  const [id] = await GetModel(RoleModel, tenantId).insert({
    name: `read grant ${randomUUID()}`,
    permissions,
  });
  return id;
}

async function permissionsOf(tenantId: string, roleId: string) {
  return (await GetModel(RoleModel, tenantId).getAll()).find(
    (role) => role._id === roleId,
  )?.permissions;
}

/** Leaves the system state row without the date, making the row first when an earlier file cleared the database. */
async function forgetTheGrant(): Promise<void> {
  const model = GetModel(SystemStateModel);
  if ((await model.getConfig()) === undefined) {
    await model.insert({
      has_onboarded: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  await unsetRawField(systemStateTableName, "ai_read_granted_at");
}

async function grantedAt(): Promise<Date | undefined> {
  return (await GetModel(SystemStateModel).getConfig())?.ai_read_granted_at;
}

describe("[unit] the one-time grant of Read through an AI agent", () => {
  const tenantA = `read-grant-a-${randomUUID()}`;
  const tenantB = `read-grant-b-${randomUUID()}`;

  before(async () => {
    await GetModel(TenantModel)
      .table.insert([
        { _id: tenantA, name: "Read grant A" },
        { _id: tenantB, name: "Read grant B" },
      ])
      .run();
    await forgetTheGrant();
  });

  after(async () => {
    await grantAiReadToExistingRoles();
  });

  it("adds Read to every role of every workspace, keeps the rest of each role and records when (fails if a workspace is skipped, a role loses a permission or the date is not written)", async () => {
    const inA = await seedRole(tenantA, [...PERMISSIONS]);
    const inB = await seedRole(tenantB, []);
    expect(await grantedAt()).to.equal(undefined);

    await grantAiReadToExistingRoles();

    expect(await permissionsOf(tenantA, inA)).to.have.members([
      ...PERMISSIONS,
      AI_READ_PERMISSION_ID,
    ]);
    expect(await permissionsOf(tenantB, inB)).to.deep.equal([
      AI_READ_PERMISSION_ID,
    ]);
    expect(await grantedAt()).to.be.instanceOf(Date);
  });

  it("gives Read to no role made after it ran (fails if every start grants it again)", async () => {
    const late = await seedRole(tenantA, [...PERMISSIONS]);
    const ranAt = await grantedAt();

    await grantAiReadToExistingRoles();

    expect(await permissionsOf(tenantA, late)).to.deep.equal(PERMISSIONS);
    expect((await grantedAt())?.getTime()).to.equal(ranAt?.getTime());
  });

  it("adds Read once to a role that holds it already when a start that stopped halfway runs again (fails if the permission is duplicated)", async () => {
    const holder = await seedRole(tenantA, [
      AI_READ_PERMISSION_ID,
      ...PERMISSIONS,
    ]);
    const missing = await seedRole(tenantB, [...PERMISSIONS]);
    await forgetTheGrant();

    await grantAiReadToExistingRoles();

    const held = await permissionsOf(tenantA, holder);
    expect(held?.filter((id) => id === AI_READ_PERMISSION_ID)).to.have.length(
      1,
    );
    expect(await permissionsOf(tenantB, missing)).to.include(
      AI_READ_PERMISSION_ID,
    );
    expect(await grantedAt()).to.be.instanceOf(Date);
  });
});
