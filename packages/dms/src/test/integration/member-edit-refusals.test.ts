import { mock } from "node:test";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { Hook } from "@antelopejs/interface-dms/hooks";
import { observeTenantLifecycle } from "@antelopejs/interface-dms/tenant-lifecycle";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { setMemberOwnership } from "../../pages/members";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";
import { withHook } from "../helpers/member-action-fixtures";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;

const members = () => GetModel(TenantMemberModel, DEFAULT_TENANT_ID);

const ownsPlatform = async (userId: string) =>
  (await GetModel(UserModel).get(userId))?.owner === true;

interface SentMemberEdit {
  isTenantOwner?: boolean | string;
  roleIds?: number | number[];
}

const edit = (client: AxiosInstance, id: string, body: SentMemberEdit) =>
  client.put("/api/tables/members/edit", body, { params: { id } });

describe("[integration] a refused edit in the members table", () => {
  let owner: AxiosInstance;
  let member: RegisteredUser;
  let memberId: string;

  beforeEach(async () => {
    await resetDatabase();
    owner = authorizedClient((await registerUser({ owner: true })).accessToken);
    member = await registerUser();
    memberId = defined(await members().getByUser(member.userId))._id;
  });

  it("keeps no admission for a malformed body, whoever sends it (fails when the change is described before the caller and the body are checked)", async () => {
    const body = { roleIds: 5 };
    const byOwner = await edit(owner, memberId, body);
    const byMember = await edit(
      authorizedClient(member.accessToken),
      memberId,
      body,
    );

    expect(byOwner.status).to.equal(HTTP_BAD_REQUEST);
    expect(byMember.status).to.equal(HTTP_FORBIDDEN);
    const { activeAttemptIds } =
      await observeTenantLifecycle(DEFAULT_TENANT_ID);
    expect(activeAttemptIds).to.deep.equal([]);
  });

  it("leaves the platform ownership alone (fails when the owner flag is copied before the row is written)", async () => {
    const [lastOwner] = await members().listOwners();
    const refusals = [
      await edit(owner, lastOwner._id, { isTenantOwner: "x" }),
      await edit(owner, memberId, { isTenantOwner: true, roleIds: [5] }),
    ];
    for (const { status } of refusals)
      expect(status).to.equal(HTTP_BAD_REQUEST);

    const failure = new Error("The member was not stored");
    mock.method(TenantMemberModel.prototype, "update", async () => {
      throw failure;
    });
    try {
      const promoted = setMemberOwnership(DEFAULT_TENANT_ID, memberId, true);
      expect(await promoted.catch((error: unknown) => error)).to.equal(failure);
    } finally {
      mock.restoreAll();
    }
    expect(await ownsPlatform(lastOwner.userId)).to.equal(true);
    expect(await ownsPlatform(member.userId)).to.equal(false);

    for (const isTenantOwner of [true, false]) {
      const edited = await edit(owner, memberId, { isTenantOwner });
      expect(edited.status, JSON.stringify(edited.data)).to.equal(HTTP_OK);
      expect(await ownsPlatform(member.userId)).to.equal(isTenantOwner);
    }
  });

  it("keeps the platform ownership in step when the owner flag moves before the edit is written (fails when the flag the edit was planned on decides)", async () => {
    const [role] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
      name: "Taken away",
      permissions: [],
    });
    await members().update(memberId, { roleIds: [role] });
    const promoteOnce = async ({ kind }: { kind: string }) => {
      if (kind !== "ownership")
        await setMemberOwnership(DEFAULT_TENANT_ID, memberId, true);
    };

    await withHook(Hook.MEMBER_BEING_CHANGED, promoteOnce, async () => {
      const edited = await edit(owner, memberId, {
        isTenantOwner: false,
        roleIds: [],
      });
      expect(edited.status, JSON.stringify(edited.data)).to.equal(HTTP_OK);
    });

    const stored = defined(await members().get(memberId));
    expect(stored.isTenantOwner).to.equal(false);
    expect(await ownsPlatform(member.userId)).to.equal(false);
  });
});
