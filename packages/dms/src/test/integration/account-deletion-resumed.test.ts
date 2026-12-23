import { setTimeout as sleep } from "node:timers/promises";
import { HTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantMemberModel, TenantModel } from "@antelopejs/interface-dms/db";
import {
  Hook,
  type HookHandler,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import {
  closeTenantLifecycleAdmission,
  observeTenantLifecycle,
  pauseTenantLifecycleAdmission,
  resumeTenantLifecycleAdmission,
} from "@antelopejs/interface-dms/tenant-lifecycle";
import { expect } from "chai";
import { type UserErasure, UserErasureModel } from "../../db";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { countRawDocuments, resetDatabase } from "../helpers/db";
import { captureErrors } from "../helpers/logging";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const HTTP_PAYMENT_REQUIRED = 402;
const ACCOUNT_DELETION = "/dms/pages/settings/user/profile/account-deletion";
const OTHER_WORKSPACE = "resumed-deletion-other";
const WORKSPACE_LEFT_BEFORE = "resumed-deletion-left";
const BARRIER = "resumed-deletion-barrier";
const DEADLINE_MS = 15_000;
const POLL_MS = 50;
/** Several looks of the harness's 250 ms poll. */
const SETTLE_MS = 1500;
const DAY_MS = 86_400_000;
/** No storage accepts it, so the avatar it names cannot be deleted. */
const UNDELETABLE_KEY = "../outside-the-storage";

type DeletionPayload = Parameters<HookHandler<Hook.USER_DELETED>>[0];

async function until(
  what: string,
  holds: () => Promise<boolean> | boolean,
): Promise<void> {
  const deadline = Date.now() + DEADLINE_MS;
  while (!(await holds())) {
    if (Date.now() > deadline) {
      expect.fail(`${what}: not within ${DEADLINE_MS} ms`);
    }
    await sleep(POLL_MS);
  }
}

const askDeletion = (member: RegisteredUser, password = member.password) =>
  authorizedClient(member.accessToken).post(ACCOUNT_DELETION, {
    password,
    confirmation: member.email,
  });

const storedDeletions = () => countRawDocuments("user_erasures");

const deletionEnded = () =>
  until("the deletion ended", async () => (await storedDeletions()) === 0);

async function hasAccount({ userId }: RegisteredUser): Promise<boolean> {
  return (await GetModel(UserModel).get(userId)) !== undefined;
}

async function isMember(
  { userId }: RegisteredUser,
  tenantId: string,
): Promise<boolean> {
  const members = GetModel(TenantMemberModel, tenantId);
  return (await members.getByUser(userId)) !== undefined;
}

const join = ({ userId }: RegisteredUser, tenantId: string) =>
  applyTenantOwnership(GetModel(UserModel), userId, tenantId, {
    roleIds: [],
    isTenantOwner: false,
    invitedBy: null,
  });

async function pause(tenantId: string): Promise<void> {
  const { revision } = await observeTenantLifecycle(tenantId);
  await pauseTenantLifecycleAdmission(tenantId, BARRIER, revision);
}

/** Stores the deletion `member` asked for, due now, as a server that stopped left it. */
async function storeCutDeletion(
  member: RegisteredUser,
  patch: Partial<UserErasure> = {},
): Promise<void> {
  await GetModel(UserErasureModel).record({
    _id: member.userId,
    email: member.email,
    tenantIds: [DEFAULT_TENANT_ID],
    reason: "self",
    stage: "account",
    requestedAt: new Date(),
    pendingHooks: [],
    tries: 0,
    nextTryAt: new Date(),
    ...patch,
  });
}

let owner: RegisteredUser;
let member: RegisteredUser;
let logged: ReturnType<typeof captureErrors>;

async function registerMembers(): Promise<void> {
  await resetDatabase();
  owner = await registerUser({ owner: true });
  member = await registerUser();
  await GetModel(TenantModel).insert({ _id: OTHER_WORKSPACE, name: "Other" });
  logged = captureErrors();
}

describe("[integration] a refused deletion", () => {
  beforeEach(registerMembers);
  afterEach(() => logged.restore());

  it("deletes nothing, then or later, whether for a wrong password, a last owner, or a workspace paused or being deleted (fails when the deletion is stored before the checks, or when the first workspace is left before the second is looked at)", async () => {
    await join(member, OTHER_WORKSPACE);
    const kept = async () => {
      await sleep(SETTLE_MS);
      expect(await storedDeletions()).to.equal(0);
      expect(await hasAccount(owner)).to.equal(true);
      expect(await isMember(owner, DEFAULT_TENANT_ID)).to.equal(true);
      expect(await hasAccount(member)).to.equal(true);
      expect(await isMember(member, DEFAULT_TENANT_ID)).to.equal(true);
      expect(await isMember(member, OTHER_WORKSPACE)).to.equal(true);
    };

    const wrongPassword = await askDeletion(member, `${member.password}!`);
    expect(wrongPassword.status).to.equal(HTTP_BAD_REQUEST);
    expect((await askDeletion(owner)).status).to.equal(HTTP_CONFLICT);
    await kept();

    await pause(OTHER_WORKSPACE);
    expect((await askDeletion(member)).status).to.equal(HTTP_CONFLICT);
    await kept();

    await resumeTenantLifecycleAdmission(OTHER_WORKSPACE, BARRIER);
    await closeTenantLifecycleAdmission(OTHER_WORKSPACE);
    expect((await askDeletion(member)).status).to.equal(HTTP_CONFLICT);
    await kept();
  });
});

describe("[integration] a deletion the server did not finish", () => {
  beforeEach(registerMembers);
  afterEach(() => logged.restore());

  it("keeps the account when the user has become the last owner (fails when a resumed deletion skips the checks, or waits for another owner to join)", async () => {
    await storeCutDeletion(owner);

    await deletionEnded();

    expect(await hasAccount(owner)).to.equal(true);
    expect(await isMember(owner, DEFAULT_TENANT_ID)).to.equal(true);
    expect(logged.messages.join("\n")).to.include(owner.userId);
  });

  it("keeps the account when a module refuses that the user leaves (fails when the refusal is tried again)", async () => {
    let asked = 0;
    const refuses = () => {
      asked += 1;
      throw new HTTPResult(HTTP_PAYMENT_REQUIRED, "$saas.refusals.locked");
    };
    RegisterHook(Hook.MEMBER_BEING_CHANGED, refuses);
    try {
      await storeCutDeletion(member);
      await deletionEnded();
      await sleep(SETTLE_MS);
    } finally {
      UnregisterHook(Hook.MEMBER_BEING_CHANGED, refuses);
    }

    expect(asked).to.equal(1);
    expect(await hasAccount(member)).to.equal(true);
    expect(await isMember(member, DEFAULT_TENANT_ID)).to.equal(true);
  });

  it("waits for a paused workspace for a day after the request, then keeps the account (fails when a pause ends the deletion, or when the account goes long after the request)", async () => {
    const late = await registerUser();
    await pause(DEFAULT_TENANT_ID);
    await storeCutDeletion(member, {
      requestedAt: new Date(Date.now() - DAY_MS + DEADLINE_MS * 4),
    });
    await storeCutDeletion(late, {
      requestedAt: new Date(Date.now() - DAY_MS),
    });
    const deletions = GetModel(UserErasureModel);
    await until(
      "both were tried",
      async () =>
        (await deletions.get(late.userId)) === undefined &&
        ((await deletions.get(member.userId))?.tries ?? 0) > 0,
    );
    expect(await hasAccount(member)).to.equal(true);

    await resumeTenantLifecycleAdmission(DEFAULT_TENANT_ID, BARRIER);
    await deletionEnded();

    expect(await hasAccount(member)).to.equal(false);
    expect(await isMember(member, DEFAULT_TENANT_ID)).to.equal(false);
    expect(await hasAccount(late)).to.equal(true);
  });

  it("tells the modules of every workspace, those left before the stop included (fails when the memberships are read again to know them)", async () => {
    const handed: DeletionPayload[] = [];
    const recordsPayload = (payload: DeletionPayload) => {
      handed.push(payload);
    };
    await join(member, OTHER_WORKSPACE);
    RegisterHook(Hook.USER_DELETED, recordsPayload);
    try {
      await storeCutDeletion(member, {
        tenantIds: [WORKSPACE_LEFT_BEFORE, DEFAULT_TENANT_ID],
        pendingHooks: [{ moduleId: "local", handler: "recordsPayload" }],
      });
      await deletionEnded();
    } finally {
      UnregisterHook(Hook.USER_DELETED, recordsPayload);
    }

    expect(await hasAccount(member)).to.equal(false);
    expect(handed).to.have.length(1);
    expect(handed[0].tenantIds).to.have.members([
      WORKSPACE_LEFT_BEFORE,
      DEFAULT_TENANT_ID,
      OTHER_WORKSPACE,
    ]);
  });

  it("answers that the account is deleted once the user is in no workspace, and goes on without them however long it takes (fails when the error is shown to a user who can no longer sign in, or when the day's limit applies)", async () => {
    const users = GetModel(UserModel);
    await users.update(member.userId, { avatar: { key: UNDELETABLE_KEY } });

    const response = await askDeletion(member);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    expect(await isMember(member, DEFAULT_TENANT_ID)).to.equal(false);
    expect(await hasAccount(member)).to.equal(true);

    const deletions = GetModel(UserErasureModel);
    await deletions.table
      .get(member.userId)
      .update({ requestedAt: new Date(Date.now() - 2 * DAY_MS) })
      .run();
    const { length } = logged.messages;
    await until("it was tried again", () => logged.messages.length > length);
    expect(await storedDeletions()).to.equal(1);

    await users.update(member.userId, { avatar: null });
    await deletionEnded();
    expect(await hasAccount(member)).to.equal(false);
    expect(logged.messages.join("\n")).to.not.include(member.email);
  });
});
