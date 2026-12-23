import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  TenantMemberModel,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import {
  Hook,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import {
  completeInviteResolution,
  decideInvite,
} from "@antelopejs/interface-dms/invite-resolution";
import { createUserInviteToken } from "@antelopejs/interface-dms/invites";
import { expect } from "chai";
import {
  SystemStateModel,
  UserErasureModel,
  UserNotificationsModel,
} from "../../db";
import { eraseFormerMembers, memberErasureHooks } from "../../hooks";
import { registerUser } from "../helpers/auth";
import {
  countRawDocuments,
  rawFieldsNaming,
  resetDatabase,
} from "../helpers/db";
import { defined } from "../helpers/defined";

const DEADLINE_MS = 15_000;
const POLL_MS = 50;
const HOUR_MS = 3_600_000;
const JOINED = "$dms.notifications.messages.collaborator_joined.title";

const inviteTo = (email: string) =>
  createUserInviteToken({
    tenantId: DEFAULT_TENANT_ID,
    email,
    language: "en",
    roleIds: [],
    asTenantOwner: false,
  });

async function tellOfJoin(userId: string, email: string): Promise<void> {
  await GetModel(UserNotificationsModel).create({
    userId,
    icon: "i-ph-bell",
    title: JOINED,
    description: JOINED.replace(/title$/, "description"),
    categoryId: "system",
    subjectId: "collaboration",
    params: { name: "Former Member", email },
  });
}

/** What an earlier release left of a member who joined by invitation, then deleted their account. */
async function formerMember(email: string): Promise<string> {
  const userId = randomUUID();
  const { inviteId } = await inviteTo(email);
  const invite = await GetModel(UserInviteModel, DEFAULT_TENANT_ID).get(
    inviteId,
  );
  await completeInviteResolution(
    await decideInvite({
      tenantId: DEFAULT_TENANT_ID,
      invite: defined(invite),
      reason: "accepted",
      userId,
    }),
  );
  const members = GetModel(TenantMemberModel, DEFAULT_TENANT_ID);
  await members.delete(defined(await members.getByUser(userId))._id);
  return userId;
}

async function untilErased(): Promise<void> {
  const deadline = Date.now() + DEADLINE_MS;
  while ((await countRawDocuments("user_erasures")) > 0) {
    if (Date.now() > deadline) expect.fail("the erasures did not end");
    await sleep(POLL_MS);
  }
}

describe("[integration] members deleted before the DMS erased them everywhere", () => {
  it("are erased once, by the DMS's own handlers, unless someone else has their address (fails when a module's handler runs for them, or when a current account loses its rows)", async () => {
    await resetDatabase();
    const systemState = GetModel(SystemStateModel);
    await systemState.insert({ has_onboarded: true });
    const owner = await registerUser({ owner: true });
    const [gone, taken, invited] = ["gone", "taken", "invited"].map(
      (kind) => `${kind}-${randomUUID()}@test.local`,
    );
    const formerIds: string[] = [];
    for (const email of [gone, taken, invited]) {
      formerIds.push(await formerMember(email));
      await tellOfJoin(owner.userId, email);
    }
    const current = await registerUser({ email: taken });
    const pending = await inviteTo(invited);
    const handed: string[] = [];
    const ofModule = ({ userId }: { userId: string }) => {
      handed.push(userId);
    };
    RegisterHook(Hook.USER_DELETED, ofModule);
    try {
      await eraseFormerMembers();
      await untilErased();
    } finally {
      UnregisterHook(Hook.USER_DELETED, ofModule);
    }

    expect(handed).to.deep.equal([]);
    expect(await rawFieldsNaming([...formerIds, gone])).to.deep.equal([]);
    expect(await rawFieldsNaming([taken])).to.include.members([
      "invite_resolutions.invite",
      "user_notifications.params",
      "users.email",
    ]);
    expect(await rawFieldsNaming([current.userId])).to.include(
      "invite_resolutions.userId",
    );
    expect(
      await GetModel(UserInviteModel, DEFAULT_TENANT_ID).get(pending.inviteId),
    ).to.include({ email: invited });

    await formerMember(gone);
    await eraseFormerMembers();
    expect(await GetModel(UserErasureModel).getAll()).to.deep.equal([]);
  });

  it("keep what a deletion under way has stored for them (fails when a module's pending handler is lost)", async () => {
    await resetDatabase();
    await GetModel(SystemStateModel).insert({ has_onboarded: true });
    await registerUser({ owner: true });
    const email = `leaving-${randomUUID()}@test.local`;
    const _id = await formerMember(email);
    const erasures = GetModel(UserErasureModel);
    const pendingHooks = [{ moduleId: "some-module", handler: "erase" }];
    await erasures.record({
      _id,
      email,
      tenantIds: [],
      reason: "self",
      stage: "modules",
      requestedAt: new Date(),
      deletedAt: new Date(),
      pendingHooks,
      tries: 1,
      nextTryAt: new Date(Date.now() + HOUR_MS),
    });

    await eraseFormerMembers();

    expect(await erasures.get(_id)).to.deep.include({ email, pendingHooks });
  });

  it("are searched for again under an address only their own erasure knows (fails when the search for all of them stands for that one)", async () => {
    await resetDatabase();
    await GetModel(SystemStateModel).insert({ has_onboarded: true });
    const owner = await registerUser({ owner: true });
    const _id = await formerMember(`joined-${randomUUID()}@test.local`);
    const email = `changed-${randomUUID()}@test.local`;
    await tellOfJoin(owner.userId, email);
    const erasures = GetModel(UserErasureModel);
    const underWay = {
      _id,
      email,
      tenantIds: [],
      reason: "self" as const,
      stage: "modules" as const,
      requestedAt: new Date(),
      deletedAt: new Date(),
      pendingHooks: memberErasureHooks(),
      tries: 1,
    };
    await erasures.record({
      ...underWay,
      nextTryAt: new Date(Date.now() + HOUR_MS),
    });

    await eraseFormerMembers();
    await erasures.record({ ...underWay, nextTryAt: new Date() });
    await untilErased();

    expect(await rawFieldsNaming([_id, email])).to.deep.equal([]);
  });
});
