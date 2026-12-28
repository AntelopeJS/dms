import { HTTPResult, IsHTTPResult } from "@antelopejs/interface-api";
import { GetResponsibleModule } from "@antelopejs/interface-core";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import {
  Hook,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import {
  RegisterSaasMode,
  internal as saasModeInternal,
} from "@antelopejs/interface-dms/utils/saas-mode";
import { expect } from "chai";
import { setTimeout as delay } from "node:timers/promises";
import { type UserErasure, UserErasureModel } from "../../db";
import { deleteAccount } from "../../pages/account";
import {
  removeTenantMember,
  setMemberOwnership,
  setMemberRoles,
} from "../../pages/members";
import { type RegisteredUser, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";

const TENANT = "last-owner-races";
const HTTP_PAYMENT_REQUIRED = 402;
const HTTP_CONFLICT = 409;
const REFUSAL = "$saas.refusals.locked";
const HELD_MS = 300;
const POLL_MS = 50;

const members = (tenantId = TENANT) => GetModel(TenantMemberModel, tenantId);
const users = () => GetModel(UserModel);

async function statusOf(change: Promise<unknown>): Promise<number | undefined> {
  try {
    await change;
    return undefined;
  } catch (error) {
    if (!IsHTTPResult(error)) throw error;
    return error.getStatus();
  }
}

const deleteUser = async ({ userId }: RegisteredUser) =>
  deleteAccount(defined(await users().get(userId)));

const demote = ({ userId }: RegisteredUser) =>
  setMemberRoles(TENANT, userId, { isTenantOwner: false });

const takeOwnership = ({ userId }: RegisteredUser) =>
  setMemberOwnership(TENANT, `${TENANT}:${userId}`, false);

const remove = ({ userId }: RegisteredUser) =>
  removeTenantMember(TENANT, userId);

/** Holds each count of the owners left, so that two checks made at once both answer before a write. */
function holdOwnerCounts(): () => void {
  const original = Object.getOwnPropertyDescriptor(
    TenantMemberModel.prototype,
    "countOwnersExcluding",
  );
  if (!original) throw new Error("TenantMemberModel counts no owners");
  TenantMemberModel.prototype.countOwnersExcluding = async function (
    this: TenantMemberModel,
    userIds: string[],
  ) {
    const owners = await this.listOwners();
    await delay(HELD_MS);
    return owners.filter(({ userId }) => !userIds.includes(userId)).length;
  };
  return () => {
    Object.defineProperty(
      TenantMemberModel.prototype,
      "countOwnersExcluding",
      original,
    );
  };
}

describe("[integration] two owners who leave at once", () => {
  let removals = 0;
  let release: () => void;
  let released: Promise<void>;

  async function holdUntilAnotherRemoval(payload: {
    tenantId: string;
  }): Promise<void> {
    if (payload.tenantId !== TENANT) return;
    removals += 1;
    if (removals > 1) release();
    await Promise.race([released, delay(HELD_MS)]);
  }

  let ada: RegisteredUser;
  let grace: RegisteredUser;

  beforeEach(async () => {
    await resetDatabase();
    removals = 0;
    released = new Promise((resolve) => {
      release = resolve;
    });
    ada = await registerUser({ owner: true });
    grace = await registerUser({ owner: true });
    for (const { userId } of [ada, grace])
      await members().insert({
        _id: `${TENANT}:${userId}`,
        userId,
        roleIds: [],
        isTenantOwner: true,
        joinedAt: new Date(),
        invitedBy: null,
      });
    RegisterHook(Hook.MEMBER_REMOVED, holdUntilAnotherRemoval);
  });
  afterEach(() => UnregisterHook(Hook.MEMBER_REMOVED, holdUntilAnotherRemoval));

  const leaving = {
    "two removals": () => [remove(ada), remove(grace)],
    "two account deletions": () => [deleteUser(ada), deleteUser(grace)],
    "an account deletion and a removal": () => [deleteUser(ada), remove(grace)],
  };
  for (const [name, leave] of Object.entries(leaving))
    it(`keeps one owner after ${name} (fails when both count the other one)`, async () => {
      const statuses = await Promise.all(leave().map(statusOf));

      expect(statuses).to.have.members([undefined, HTTP_CONFLICT]);
      expect(await members().listOwners()).to.have.length(1);
      expect(await users().countOwnersExcluding([])).to.be.greaterThan(0);
    });

  const demotions = {
    "role edits": demote,
    "ownership changes": takeOwnership,
  };
  for (const [name, change] of Object.entries(demotions))
    it(`keeps one owner after two demotions by ${name} (fails when both count the other one)`, async () => {
      const letGo = holdOwnerCounts();
      try {
        const statuses = await Promise.all(
          [ada, grace].map((owner) => statusOf(change(owner))),
        );
        expect(statuses).to.have.members([undefined, HTTP_CONFLICT]);
      } finally {
        letGo();
      }
      expect(await members().listOwners()).to.have.length(1);
    });

  it("keeps one owner after a removal and a demotion (fails when both count the other one)", async () => {
    let demotion: Promise<number | undefined> | undefined;
    const demoteMeanwhile = async () => {
      demotion = statusOf(demote(grace));
      await Promise.race([demotion, delay(HELD_MS)]);
    };
    UnregisterHook(Hook.MEMBER_REMOVED, holdUntilAnotherRemoval);
    RegisterHook(Hook.MEMBER_REMOVED, demoteMeanwhile);
    try {
      expect(await statusOf(remove(ada))).to.equal(undefined);
      expect(await demotion).to.equal(HTTP_CONFLICT);
    } finally {
      UnregisterHook(Hook.MEMBER_REMOVED, demoteMeanwhile);
    }
    expect(await members().listOwners()).to.have.length(1);
  });
});

describe("[integration] two platform owners who own no workspace and leave at once", () => {
  let ada: RegisteredUser;
  let grace: RegisteredUser;

  beforeEach(async () => {
    await resetDatabase();
    ada = await registerUser({ owner: true });
    grace = await registerUser({ owner: true });
    RegisterSaasMode();
    const { userId: customer } = await registerUser({ owner: true });
    await users().update(customer, { owner: false });
    for (const { userId } of [ada, grace]) {
      const seat = defined(await members(DEFAULT_TENANT_ID).getByUser(userId));
      await members(DEFAULT_TENANT_ID).update(seat._id, {
        isTenantOwner: false,
      });
    }
  });
  afterEach(() =>
    saasModeInternal.RegisterSaasMode.unregisterModule(
      defined(GetResponsibleModule()),
    ),
  );

  it("keeps one platform owner after two account deletions (fails when both count the other one)", async () => {
    const statuses = await Promise.all(
      [deleteUser(ada), deleteUser(grace)].map(statusOf),
    );

    expect(statuses).to.have.members([undefined, HTTP_CONFLICT]);
    expect(await users().countOwnersExcluding([])).to.equal(1);
  });

  it("leaves the platform ownership to an owner whose account deletion is refused (fails when the claim is not given back)", async () => {
    const veto = () => {
      throw new HTTPResult(HTTP_PAYMENT_REQUIRED, REFUSAL);
    };
    RegisterHook(Hook.MEMBER_BEING_CHANGED, veto);
    try {
      expect(await statusOf(deleteUser(ada))).to.equal(HTTP_PAYMENT_REQUIRED);
    } finally {
      UnregisterHook(Hook.MEMBER_BEING_CHANGED, veto);
    }
    expect((await users().get(ada.userId))?.owner).to.equal(true);
  });

  it("gives the platform ownership back when the deletion a stop cut is refused later (fails when only the request knows the account had it)", async () => {
    const erasures = GetModel(UserErasureModel);
    let cut: UserErasure | undefined;
    let owner: boolean | undefined;
    const veto = async () => {
      cut ??= await erasures.get(ada.userId);
      owner ??= (await users().get(ada.userId))?.owner;
      throw new HTTPResult(HTTP_PAYMENT_REQUIRED, REFUSAL);
    };
    RegisterHook(Hook.MEMBER_BEING_CHANGED, veto);
    try {
      await statusOf(deleteUser(ada));
      expect(owner).to.equal(false);
      await users().update(ada.userId, { owner });
      await erasures.record(
        Object.assign(defined(cut), { nextTryAt: new Date() }),
      );
      while (await erasures.get(ada.userId)) await delay(POLL_MS);
    } finally {
      UnregisterHook(Hook.MEMBER_BEING_CHANGED, veto);
    }
    expect((await users().get(ada.userId))?.owner).to.equal(true);
  });
});
