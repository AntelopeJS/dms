import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  TenantMemberModel,
  TenantModel,
  type UserInvite,
  UserInviteModel,
} from "@antelopejs/interface-dms/db";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import {
  GetRegisteredHooks,
  Hook,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import {
  completeInviteResolution,
  decideInvite,
} from "@antelopejs/interface-dms/invite-resolution";
import {
  createUserInviteToken,
  reissueUserInvite,
} from "@antelopejs/interface-dms/invites";
import {
  observeTenantLifecycle,
  pauseTenantLifecycleAdmission,
  resumeTenantLifecycleAdmission,
} from "@antelopejs/interface-dms/tenant-lifecycle";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import { expect } from "chai";
import { runCleanupUserInvites } from "../../crons";
import {
  McpActionProposalModel,
  UserErasureModel,
  UserNotificationsModel,
} from "../../db";
import { connectAgent } from "../helpers/agent-oauth";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { memberTokenOf } from "../helpers/data-tools";
import { erasuresEnded, rawFieldsNaming, resetDatabase } from "../helpers/db";
import { defined } from "../helpers/defined";
import { createClient } from "../helpers/http";
import { captureErrors } from "../helpers/logging";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const ACCOUNT_DELETION = "/dms/pages/settings/user/profile/account-deletion";
const VALIDATE_INVITE = "/api/auth/validate-invite-token";
const MESSAGES = "$dms.notifications.messages";
const DELETED_MEMBER = "$dms.notifications.deleted_member";
const INVITATIONS_HANDLER = "eraseNotificationsAndInvitations";
const OTHER_WORKSPACE = "member-erasure-other";
const LEFT_WORKSPACE = "member-erasure-left";
const MEMBER_NAME = "Erased Leaving Member";
const BARRIER = "member-erasure-barrier";
const DEADLINE_MS = 15_000;
const POLL_MS = 50;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type NotificationParams = Record<string, string | number>;

const deleteAccountOf = (member: RegisteredUser) =>
  authorizedClient(member.accessToken).post(ACCOUNT_DELETION, {
    password: member.password,
    confirmation: member.email,
  });

const linkAnswer = async (token: string, email: string) => {
  const response = await createClient().post(VALIDATE_INVITE, { token, email });
  const data: unknown = response.data;
  return { status: response.status, data };
};

const inviteTo = (
  tenantId: string,
  email: string,
  invitedBy: string | null = null,
) =>
  createUserInviteToken({
    tenantId,
    email,
    firstname: "Erased",
    lastname: "Leaving",
    language: "en",
    roleIds: [],
    asTenantOwner: false,
    invitedBy,
  });

async function storedInvite(
  tenantId: string,
  inviteId: string,
): Promise<UserInvite> {
  return defined(await GetModel(UserInviteModel, tenantId).get(inviteId));
}

async function notify(
  userId: string,
  title: string,
  params: NotificationParams,
): Promise<string> {
  const { _id } = await GetModel(UserNotificationsModel).create({
    userId,
    icon: "i-ph-bell",
    title,
    description: title.replace(/title$/, "description"),
    categoryId: "system",
    subjectId: "collaboration",
    params,
  });
  return _id;
}

async function paramsOf(id: string): Promise<NotificationParams> {
  const notification = await GetModel(UserNotificationsModel).get(id);
  return defined(defined(notification).params);
}

/** What lets agents act as the member: a token, a connection, its authorization and a proposal. */
async function leaveAgentAccess(member: RegisteredUser): Promise<void> {
  const person = { ...member, tenantId: DEFAULT_TENANT_ID };
  await memberTokenOf(person);
  await connectAgent(person);
  const now = new Date();
  await GetModel(McpActionProposalModel, LEFT_WORKSPACE).insert({
    revision: randomUUID(),
    userId: member.userId,
    rateKey: randomUUID(),
    actionId: "erase-test",
    kind: "edit",
    canonicalInput: "{}",
    requests: [],
    preview: {},
    createdAt: now,
    expiresAt: new Date(now.getTime() + HOUR_MS),
  });
}

async function startExportIn(tenantId: string, userId: string): Promise<void> {
  await GetModel(ExportJobModel, tenantId).createNewJob({
    jobId: randomUUID(),
    userId,
    scope: "member-erasure",
    context: null,
    filename: "rows",
    extension: "csv",
    contentType: "text/csv",
    delivery: "download",
    retainUntilExpiry: true,
  });
}

/** Runs the DMS handler of invitations and notifications as a retry of a deletion made at `deletedAt`. */
async function retryInvitations(
  { userId, email }: Pick<RegisteredUser, "userId" | "email">,
  deletedAt: Date,
): Promise<void> {
  const erasures = GetModel(UserErasureModel);
  const { moduleId, handler } = defined(
    GetRegisteredHooks(Hook.USER_DELETED).find(
      (hook) => hook.handler.name === INVITATIONS_HANDLER,
    ),
  );
  await erasures.record({
    _id: userId,
    email,
    tenantIds: [],
    reason: "self",
    stage: "modules",
    requestedAt: deletedAt,
    deletedAt,
    pendingHooks: [{ moduleId: moduleId ?? null, handler: handler.name }],
    tries: 0,
    nextTryAt: new Date(),
  });
  const deadline = Date.now() + DEADLINE_MS;
  while (await erasures.get(userId)) {
    if (Date.now() > deadline) expect.fail("the erasure did not end");
    await sleep(POLL_MS);
  }
}

/** An empty database with its owner and two more workspaces. */
async function seedWorkspaces(): Promise<RegisteredUser> {
  await resetDatabase();
  const owner = await registerUser({ owner: true, name: "Staying Owner" });
  await GetModel(TenantModel).insert([
    { _id: OTHER_WORKSPACE, name: "Other" },
    { _id: LEFT_WORKSPACE, name: "Left" },
  ]);
  return owner;
}

describe("[integration] what the DMS keeps of a deleted member", () => {
  let owner: RegisteredUser;

  beforeEach(async () => {
    owner = await seedWorkspaces();
  });

  it("names the member nowhere, and lets nobody in through their invitations (fails when a table keeps the id, the email or the name)", async () => {
    const email = `leaving-${randomUUID()}@test.local`;
    const resent = await inviteTo(OTHER_WORKSPACE, email, owner.userId);
    const pending = await reissueUserInvite(
      OTHER_WORKSPACE,
      await storedInvite(OTHER_WORKSPACE, resent.inviteId),
      owner.userId,
    );
    const member = await registerUser({ email, name: MEMBER_NAME });

    await leaveAgentAccess(member);
    await startExportIn(LEFT_WORKSPACE, member.userId);
    const guest = await registerUser({ name: "Invited Guest" });
    await applyTenantOwnership(
      GetModel(UserModel),
      guest.userId,
      OTHER_WORKSPACE,
      { roleIds: [], isTenantOwner: true, invitedBy: member.userId },
    );
    const sent = await inviteTo(
      DEFAULT_TENANT_ID,
      `sent-${randomUUID()}@test.local`,
      member.userId,
    );
    const roles = await notify(
      guest.userId,
      `${MESSAGES}.roles_changed.title`,
      {
        roles: "Editor",
        actor: MEMBER_NAME,
      },
    );
    const ofModule = await notify(guest.userId, "$shop.notifications.order", {
      order: 12,
      buyer: MEMBER_NAME,
      buyerId: member.userId,
      contact: member.email.toUpperCase(),
    });
    const before = await rawFieldsNaming([member.userId, email, MEMBER_NAME]);
    expect(before).to.include.members([
      "agent_connections.userId",
      "export_jobs.userId",
      "invite_resolutions.invite",
      "invite_resolutions.replacement",
      "invite_resolutions.userId",
      "mcp_action_proposals.userId",
      "member_tokens.userId",
      "oauth_authorizations.userId",
      "tenant_members.invitedBy",
      "user_invites.email",
      "user_invites.invitedBy",
      "user_notifications.params",
    ]);

    const deletion = await deleteAccountOf(member);
    expect(deletion.status, JSON.stringify(deletion.data)).to.equal(HTTP_OK);
    await erasuresEnded();

    expect(
      await rawFieldsNaming([member.userId, email, MEMBER_NAME]),
    ).to.deep.equal([]);
    for (const token of [defined(resent.token), pending.token]) {
      expect(await linkAnswer(token, email)).to.deep.equal({
        status: HTTP_BAD_REQUEST,
        data: "error.invalid_token",
      });
    }
    expect(await paramsOf(roles)).to.deep.equal({
      roles: "Editor",
      actor: DELETED_MEMBER,
    });
    expect(await paramsOf(ofModule)).to.deep.equal({
      order: 12,
      buyer: DELETED_MEMBER,
      buyerId: "",
      contact: DELETED_MEMBER,
    });
    const stillSent = await storedInvite(DEFAULT_TENANT_ID, sent.inviteId);
    expect(stillSent.invitedBy).to.equal(null);
    expect(
      await linkAnswer(defined(sent.token), stillSent.email),
    ).to.deep.equal({
      status: HTTP_BAD_REQUEST,
      data: "error.invite_expired",
    });
  });

  it("finds the member under any param name a module gives (fails when a name with a dot or a dollar is read as a path)", async () => {
    const member = await registerUser({ name: MEMBER_NAME });
    const notified = await notify(owner.userId, "$shop.notifications.order", {
      "order.contact": member.email.toUpperCase(),
      $buyer: MEMBER_NAME,
      $buyerId: member.userId,
    });

    expect((await deleteAccountOf(member)).status).to.equal(HTTP_OK);

    expect(await paramsOf(notified)).to.deep.equal({
      "order.contact": DELETED_MEMBER,
      $buyer: DELETED_MEMBER,
      $buyerId: "",
    });
  });

  it("keeps the member's name in notifications when the deletion is refused, and a namesake's always (fails when the name goes before the workspaces are left, or without looking at the actor's id)", async () => {
    const member = await registerUser({ name: MEMBER_NAME });
    const title = `${MESSAGES}.ownership_granted.title`;
    const byName = { actor: MEMBER_NAME };
    const byNamesake = { actor: MEMBER_NAME, actorId: randomUUID() };
    const old = await notify(owner.userId, title, byName);
    const namesake = await notify(owner.userId, title, byNamesake);
    const { revision } = await observeTenantLifecycle(DEFAULT_TENANT_ID);
    await pauseTenantLifecycleAdmission(DEFAULT_TENANT_ID, BARRIER, revision);

    expect((await deleteAccountOf(member)).status).to.equal(HTTP_CONFLICT);

    expect(await paramsOf(old)).to.deep.equal(byName);
    expect(await paramsOf(namesake)).to.deep.equal(byNamesake);
    await resumeTenantLifecycleAdmission(DEFAULT_TENANT_ID, BARRIER);
    expect((await deleteAccountOf(member)).status).to.equal(HTTP_OK);
    expect(await paramsOf(old)).to.deep.equal({ actor: DELETED_MEMBER });
    expect(await paramsOf(namesake)).to.deep.equal(byNamesake);
  });
});

describe("[integration] a deleted member's name in the notifications that hold no id", () => {
  let owner: RegisteredUser;

  beforeEach(async () => {
    owner = await seedWorkspaces();
  });

  it("keeps a name another account bears, until the last of them goes (fails when the name alone picks the notifications)", async () => {
    const actor = await registerUser({ name: MEMBER_NAME });
    const namesake = await registerUser({ name: MEMBER_NAME });
    const byName = { actor: MEMBER_NAME };
    const notified = await notify(
      owner.userId,
      `${MESSAGES}.member_removed.title`,
      byName,
    );

    expect((await deleteAccountOf(namesake)).status).to.equal(HTTP_OK);
    expect(await paramsOf(notified)).to.deep.equal(byName);

    expect((await deleteAccountOf(actor)).status).to.equal(HTTP_OK);
    expect(await paramsOf(notified)).to.deep.equal({ actor: DELETED_MEMBER });
  });

  it("keeps a name in a notification older than the account (fails when a new account takes a former one's name out)", async () => {
    const byName = { actor: MEMBER_NAME };
    const notified = await notify(
      owner.userId,
      `${MESSAGES}.member_removed.title`,
      byName,
    );
    await sleep(POLL_MS);
    const newcomer = await registerUser({ name: MEMBER_NAME });

    expect((await deleteAccountOf(newcomer)).status).to.equal(HTTP_OK);
    expect(await paramsOf(notified)).to.deep.equal(byName);
  });
});

describe("[integration] a member's invitations and addresses, once deleted", () => {
  let owner: RegisteredUser;

  beforeEach(async () => {
    owner = await seedWorkspaces();
  });

  it("leaves what the address received after the deletion to its new account (fails when a late retry matches the email alone)", async () => {
    const email = `reused-${randomUUID()}@test.local`;
    const former = { userId: randomUUID(), email };
    const old = await inviteTo(OTHER_WORKSPACE, email);
    await sleep(POLL_MS);
    const deletedAt = new Date();
    await sleep(POLL_MS);
    const added = await inviteTo(LEFT_WORKSPACE, email);
    const about = { name: "New Person", email };
    const notified = await notify(
      owner.userId,
      `${MESSAGES}.collaborator_joined.title`,
      about,
    );

    await retryInvitations(former, deletedAt);

    expect(await linkAnswer(defined(old.token), email)).to.have.property(
      "status",
      HTTP_BAD_REQUEST,
    );
    expect(await linkAnswer(defined(added.token), email)).to.have.property(
      "status",
      HTTP_OK,
    );
    expect(await storedInvite(LEFT_WORKSPACE, added.inviteId)).to.include({
      email,
      firstname: "Erased",
    });
    expect(await paramsOf(notified)).to.deep.equal(about);
  });

  it("erases the address the member joined under, unless someone else has it now (fails when only the last address is looked for, or when another member's rows are blanked)", async () => {
    const [free, taken] = ["free", "taken"].map(
      (kind) => `${kind}-${randomUUID()}@test.local`,
    );
    const movedFromFree = await registerUser({ email: free });
    const movedFromTaken = await registerUser({ email: taken });
    const users = GetModel(UserModel);
    for (const { userId } of [movedFromFree, movedFromTaken]) {
      await users.update(userId, { email: `moved-${userId}@test.local` });
    }
    const successor = await registerUser({ email: taken });

    for (const member of [movedFromFree, movedFromTaken]) {
      const user = defined(await users.get(member.userId));
      const deletion = await deleteAccountOf({ ...member, email: user.email });
      expect(deletion.status, JSON.stringify(deletion.data)).to.equal(HTTP_OK);
    }

    expect(await rawFieldsNaming([free])).to.deep.equal([]);
    const decisions = await GetModel(
      InviteResolutionsModel,
      DEFAULT_TENANT_ID,
    ).getAll();
    const ofTaken = decisions.filter(({ invite }) => invite.email === taken);
    expect(ofTaken.map(({ userId }) => userId)).to.deep.equal([
      successor.userId,
    ]);
  });

  it("closes an acceptance cut midway, so the nightly job makes no member of a deleted account (fails when the decision stays open)", async () => {
    const member = await registerUser();
    const { inviteId } = await inviteTo(OTHER_WORKSPACE, member.email);
    await decideInvite({
      tenantId: OTHER_WORKSPACE,
      invite: await storedInvite(OTHER_WORKSPACE, inviteId),
      reason: "accepted",
      userId: member.userId,
    });

    const deletion = await deleteAccountOf(member);
    expect(deletion.status, JSON.stringify(deletion.data)).to.equal(HTTP_OK);
    await runCleanupUserInvites();
    await erasuresEnded();

    expect(
      await GetModel(TenantMemberModel, OTHER_WORKSPACE).getAll(),
    ).to.deep.equal([]);
    expect(await rawFieldsNaming([member.userId, member.email])).to.deep.equal(
      [],
    );
  });

  it("ends an invitation a module keeps from ending 30 days after the deletion, without the module (fails when the erasure is tried forever)", async () => {
    const email = `kept-${randomUUID()}@test.local`;
    const invites = GetModel(UserInviteModel, OTHER_WORKSPACE);
    const refuses = () => {
      throw new Error("this module keeps the invitation");
    };
    const { inviteId } = await inviteTo(OTHER_WORKSPACE, email);
    await invites.table
      .get(inviteId)
      .update({ createdAt: new Date(Date.now() - 60 * DAY_MS) })
      .run();
    const invite = await storedInvite(OTHER_WORKSPACE, inviteId);
    RegisterHook(Hook.INVITE_DELETED, refuses);
    const logged = captureErrors();
    try {
      const decision = await decideInvite({
        tenantId: OTHER_WORKSPACE,
        invite,
        reason: "cancelled",
      });
      await completeInviteResolution(decision).then(
        () => expect.fail("the module refuses"),
        () => undefined,
      );
      await retryInvitations(
        { userId: randomUUID(), email },
        new Date(Date.now() - 31 * DAY_MS),
      );
    } finally {
      logged.restore();
      UnregisterHook(Hook.INVITE_DELETED, refuses);
    }
    expect(await invites.get(inviteId)).to.equal(undefined);
    expect(await rawFieldsNaming([email])).to.deep.equal([]);
  });
});

describe("[integration] rows made in the millisecond of a member's deletion", () => {
  let owner: RegisteredUser;

  beforeEach(async () => {
    owner = await seedWorkspaces();
  });

  it("erases a notification made in the millisecond of the deletion (fails when only an older one names the member by email)", async () => {
    const email = `same-ms-${randomUUID()}@test.local`;
    const notified = await notify(owner.userId, "$shop.notifications.order", {
      contact: email,
    });
    const { createdAt } = defined(
      await GetModel(UserNotificationsModel).get(notified),
    );

    await retryInvitations({ userId: randomUUID(), email }, createdAt);

    expect(await paramsOf(notified)).to.deep.equal({ contact: DELETED_MEMBER });
    expect(await rawFieldsNaming([email])).to.deep.equal([]);
  });

  it("cancels and erases an invitation made in the millisecond of the deletion (fails when only an older one counts as sent to the member)", async () => {
    const email = `same-ms-${randomUUID()}@test.local`;
    const { inviteId, token } = await inviteTo(OTHER_WORKSPACE, email);
    const { createdAt } = await storedInvite(OTHER_WORKSPACE, inviteId);

    await retryInvitations(
      { userId: randomUUID(), email },
      new Date(createdAt),
    );

    expect(await linkAnswer(defined(token), email)).to.have.property(
      "status",
      HTTP_BAD_REQUEST,
    );
    expect(await rawFieldsNaming([email])).to.deep.equal([]);
  });
});
