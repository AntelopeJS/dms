import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";

const USER_ID = "members-order-user";
const FIRST_TENANT = "members-order-tenant-b";
const SECOND_TENANT = "members-order-tenant-c";
const THIRD_TENANT = "members-order-tenant-a";
const TENANTS = [FIRST_TENANT, SECOND_TENANT, THIRD_TENANT];

const FIRST = { _id: "members-order-b", joinedAt: new Date(1_000) };
const SECOND = { _id: "members-order-c", joinedAt: new Date(2_000) };
const THIRD = { _id: "members-order-a", joinedAt: new Date(3_000) };

async function join(
  tenantId: string,
  member: { _id: string; joinedAt: Date },
  userId: string,
  isTenantOwner = true,
): Promise<void> {
  await GetModel(TenantMemberModel, tenantId)
    .table.insert({ ...member, userId, isTenantOwner, roleIds: [] })
    .run();
}

async function clear(): Promise<void> {
  for (const tenantId of TENANTS) {
    await GetModel(TenantMemberModel, tenantId).table.delete().run();
  }
}

describe("[unit] tenant members — lists follow the joining order", () => {
  beforeEach(clear);
  after(clear);

  it("lists a user's tenants oldest first, neither by id nor by insertion", async () => {
    await join(SECOND_TENANT, SECOND, USER_ID);
    await join(THIRD_TENANT, THIRD, USER_ID);
    await join(FIRST_TENANT, FIRST, USER_ID);

    const memberships = await GetModel(
      TenantMemberModel,
      CROSS_INSTANCE,
    ).listByUserWithTenantIds(USER_ID);

    expect(memberships.map(({ tenantId }) => tenantId)).to.deep.equal([
      FIRST_TENANT,
      SECOND_TENANT,
      THIRD_TENANT,
    ]);
  });

  it("lists the owners oldest first, neither by id nor by insertion", async () => {
    await join(FIRST_TENANT, SECOND, "second-owner");
    await join(FIRST_TENANT, THIRD, "third-owner");
    await join(FIRST_TENANT, FIRST, "first-owner");
    await join(
      FIRST_TENANT,
      { _id: "members-order-d", joinedAt: new Date(0) },
      "earlier-member",
      false,
    );

    const owners = await GetModel(TenantMemberModel, FIRST_TENANT).listOwners();

    expect(owners.map(({ userId }) => userId)).to.deep.equal([
      "first-owner",
      "second-owner",
      "third-owner",
    ]);
  });
});
