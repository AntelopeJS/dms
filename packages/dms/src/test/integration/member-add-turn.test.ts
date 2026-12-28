import { HTTPResult, IsHTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import {
  TenantMemberModel,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import {
  Hook,
  type MemberChange,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import {
  completeInviteResolution,
  decideInvite,
} from "@antelopejs/interface-dms/invite-resolution";
import { createUserInviteToken } from "@antelopejs/interface-dms/invites";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import { expect } from "chai";
import { resetDatabase } from "../helpers/db";

const TENANT = "member-add-turn";
const OTHER_TENANT = "member-add-turn-other";
const SEATS = 1;
const HTTP_PAYMENT_REQUIRED = 402;
const COUNTED_AT_ONCE_MS = 100;
const MEMBER = { roleIds: [], isTenantOwner: false };

const memberCount = async (tenantId: string) =>
  (await GetModel(TenantMemberModel, tenantId).getAll()).length;

/** Refuses a member past the workspace's seats, as a plan limit does. */
async function limitSeats({ tenantId }: { tenantId: string }): Promise<void> {
  const taken = await memberCount(tenantId);
  await new Promise((resolve) => setTimeout(resolve, COUNTED_AT_ONCE_MS));
  if (taken >= SEATS)
    throw new HTTPResult(HTTP_PAYMENT_REQUIRED, "$test.seat_limit_reached");
}

const add = (userId: string, tenantId = TENANT) =>
  applyTenantOwnership(GetModel(UserModel), userId, tenantId, MEMBER);

async function acceptAs(userId: string): Promise<void> {
  const { inviteId } = await createUserInviteToken({
    tenantId: TENANT,
    email: `${userId}@test.local`,
    language: "en",
    roleIds: [],
    asTenantOwner: false,
  });
  const invite = await GetModel(UserInviteModel, TENANT).get(inviteId);
  if (!invite) throw new Error("the invitation is not stored");
  await completeInviteResolution(
    await decideInvite({
      tenantId: TENANT,
      invite,
      reason: "accepted",
      userId,
    }),
  );
}

/** The statuses of the refused ones of additions made at once. */
async function refusalsOf(...additions: Promise<void>[]): Promise<number[]> {
  const statuses: number[] = [];
  const settle = async (addition: Promise<void>) => {
    try {
      await addition;
    } catch (error) {
      if (!IsHTTPResult(error)) throw error;
      statuses.push(error.getStatus());
    }
  };
  await Promise.all(additions.map(settle));
  return statuses;
}

describe("[integration] a member limit and additions made at once", () => {
  beforeEach(async () => {
    await resetDatabase();
    RegisterHook(Hook.MEMBER_BEING_ADDED, limitSeats);
  });
  afterEach(() => UnregisterHook(Hook.MEMBER_BEING_ADDED, limitSeats));

  it("holds for two direct additions", async () => {
    const refusals = await refusalsOf(add("ada"), add("grace"));

    expect(refusals).to.deep.equal([HTTP_PAYMENT_REQUIRED]);
    expect(await memberCount(TENANT)).to.equal(SEATS);
  });

  it("holds for an accepted invitation and a direct addition", async () => {
    const refusals = await refusalsOf(acceptAs("ada"), add("grace"));

    expect(refusals).to.deep.equal([HTTP_PAYMENT_REQUIRED]);
    expect(await memberCount(TENANT)).to.equal(SEATS);
  });

  it("lets the next addition in after a refused one", async () => {
    await add("ada");
    await refusalsOf(add("grace"));
    await GetModel(TenantMemberModel, TENANT).table.delete().run();

    await add("grace");

    expect(await memberCount(TENANT)).to.equal(SEATS);
  });

  it("adds the same person once when asked twice at once", async () => {
    await Promise.all([add("ada"), add("ada")]);

    expect(await memberCount(TENANT)).to.equal(SEATS);
  });

  it("announces that person as added once, and the second call as the change it makes (fails when both calls read the user as new)", async () => {
    const added: string[] = [];
    const changed: string[] = [];
    const onAdded = ({ userId }: { userId: string }) => void added.push(userId);
    const onChange = ({ kind }: MemberChange) => void changed.push(kind);
    RegisterHook(Hook.MEMBER_ADDED, onAdded);
    RegisterHook(Hook.MEMBER_BEING_CHANGED, onChange);
    try {
      await Promise.all([
        add("ada"),
        applyTenantOwnership(GetModel(UserModel), "ada", TENANT, {
          roleIds: ["reader"],
          isTenantOwner: false,
        }),
      ]);
    } finally {
      UnregisterHook(Hook.MEMBER_ADDED, onAdded);
      UnregisterHook(Hook.MEMBER_BEING_CHANGED, onChange);
    }

    expect(added).to.deep.equal(["ada"]);
    expect(changed).to.deep.equal(["added", "added", "roles"]);
  });

  it("leaves the first membership when a hook refuses the second call's change (fails when the change is written unannounced)", async () => {
    const refuseOwnership = ({ kind }: MemberChange) => {
      if (kind === "ownership")
        throw new HTTPResult(HTTP_PAYMENT_REQUIRED, "$test.refused");
    };
    RegisterHook(Hook.MEMBER_BEING_CHANGED, refuseOwnership);
    try {
      const refusals = await refusalsOf(
        add("ada"),
        applyTenantOwnership(GetModel(UserModel), "ada", TENANT, {
          roleIds: [],
          isTenantOwner: true,
        }),
      );
      expect(refusals).to.deep.equal([HTTP_PAYMENT_REQUIRED]);
    } finally {
      UnregisterHook(Hook.MEMBER_BEING_CHANGED, refuseOwnership);
    }
    expect(await memberCount(TENANT)).to.equal(SEATS);
  });

  it("counts each workspace on its own", async () => {
    await Promise.all([add("ada"), add("ada", OTHER_TENANT)]);

    expect(await memberCount(TENANT)).to.equal(SEATS);
    expect(await memberCount(OTHER_TENANT)).to.equal(SEATS);
  });
});
