import { strict as assert } from "node:assert";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { HTTPResult } from "@antelopejs/interface-api";
import { UserInviteModel } from "@antelopejs/interface-dms/db";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import {
  Hook,
  type InviteDeletedHookPayload,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { completeInviteResolution } from "@antelopejs/interface-dms/invite-resolution";
import { observeTenantLifecycle } from "@antelopejs/interface-dms/tenant-lifecycle";
import { runCleanupUserInvites } from "../../crons";
import { resetDatabase } from "../helpers/db";
import { gate } from "../helpers/invite-holds";

const TENANT = "invite-clean-up-tenant";
const EXPIRED = ["a", "b", "c"];

describe("[integration] the clean-up of several expired invites of a workspace", () => {
  let onDeleted: (payload: InviteDeletedHookPayload) => Promise<void>;
  let ended: string[];
  let invites: UserInviteModel;

  const deletedHook = async (payload: InviteDeletedHookPayload) => {
    await onDeleted(payload);
    return undefined;
  };

  beforeEach(async () => {
    await resetDatabase();
    ended = [];
    invites = GetModel(UserInviteModel, TENANT);
    await invites.insert(
      EXPIRED.map((id) => ({
        _id: id,
        token: `token-${id}`,
        email: `${id}@example.test`,
        language: "en",
        roles_ids: [],
        asTenantOwner: false,
        expiresAt: new Date(0),
      })),
    );
    RegisterHook(Hook.INVITE_DELETED, deletedHook);
  });

  afterEach(() => UnregisterHook(Hook.INVITE_DELETED, deletedHook));

  it("ends the others when one fails, and keeps the admission of a failure but not of a refusal (fails when one failure stops its workspace, or when a refusal blocks the workspace's deletion)", async () => {
    let failure: Error | HTTPResult | undefined;
    onDeleted = async ({ inviteId }) => {
      if (inviteId === "b" && failure) throw failure;
      ended.push(inviteId);
    };
    const admissions = async () =>
      (await observeTenantLifecycle(TENANT)).activeAttemptIds.length;

    failure = new HTTPResult(409);
    await runCleanupUserInvites();
    assert.deepEqual(ended.sort(), ["a", "c"]);
    assert.equal(await admissions(), 0);

    failure = new Error("effect acknowledgement lost");
    await runCleanupUserInvites();
    assert.equal(await admissions(), 1);
    assert.ok(await invites.get("b"));

    failure = undefined;
    await runCleanupUserInvites();
    assert.deepEqual(ended.sort(), EXPIRED);
    assert.equal(await invites.get("b"), undefined);
  });

  it("does not end again those another call or process ended meanwhile (fails when a clean-up trusts the decisions it read at its start)", async () => {
    const { parked, release, pass } = gate();
    onDeleted = async ({ inviteId }) => {
      ended.push(inviteId);
      if (ended.length === 1) await pass();
    };

    const slow = runCleanupUserInvites();
    await parked;
    const [inFlight] = ended;
    const decisions = await GetModel(InviteResolutionsModel, TENANT).getAll();
    const next = decisions.find(({ invite }) => invite._id !== inFlight);
    assert.ok(next);
    await completeInviteResolution(next);
    await runCleanupUserInvites();
    release();
    await slow;

    assert.deepEqual(
      ended.filter((id) => id !== inFlight).sort(),
      EXPIRED.filter((id) => id !== inFlight),
    );
  });
});
