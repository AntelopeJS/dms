import { setTimeout as sleep } from "node:timers/promises";
import {
  WriteObservers,
  type WriteEvent,
} from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  Hook,
  type HookHandler,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import { AuditEventModel, type UserErasure, UserErasureModel } from "../../db";
import { startUserErasures } from "../../hooks";
import { accountDeletionSteps } from "../../pages/account";
import { MemberBadgeModel } from "../attachment-host/member-visits";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import {
  countRawDocuments,
  erasuresEnded,
  rawFieldsNaming,
  resetDatabase,
} from "../helpers/db";
import { captureErrors } from "../helpers/logging";

const HTTP_OK = 200;
const ACCOUNT_DELETION = "/dms/pages/settings/user/profile/account-deletion";
const ERASURES = "user_erasures";
const DEADLINE_MS = 15_000;
const POLL_MS = 50;
/** Several looks of the harness's 250 ms poll. */
const SETTLE_MS = 1500;
const DAY_MS = 86_400_000;
const REMOVED_MODULE = "module-removed-since";
const KEEPS_POLLER_BUSY = { userId: "deleted-first", email: "first@gone.test" };
const CLAIMED = { userId: "deleted-second", email: "second@gone.test" };

type DeletionHandler = HookHandler<Hook.USER_DELETED>;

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

async function withHandlers(
  handlers: DeletionHandler[],
  run: () => Promise<void>,
): Promise<void> {
  for (const handler of handlers) RegisterHook(Hook.USER_DELETED, handler);
  try {
    await run();
  } finally {
    for (const handler of handlers) UnregisterHook(Hook.USER_DELETED, handler);
  }
}

async function badgesOf(userId: string): Promise<number> {
  const badges = await GetModel(MemberBadgeModel).getAll();
  return badges.filter(({ memberId }) => memberId === userId).length;
}

async function eraseBadges(userId: string): Promise<void> {
  await GetModel(MemberBadgeModel)
    .table.filter((row) => row.key("memberId").eq(userId))
    .delete()
    .run();
}

const erasuresLeft = () => countRawDocuments(ERASURES);

/** Stores an erasure of a deleted account that is due now, as a stopped instance left it. */
async function storeDueErasure(
  member: Pick<RegisteredUser, "userId" | "email">,
  patch: Pick<UserErasure, "pendingHooks"> & { deletedAt: Date },
): Promise<void> {
  await GetModel(UserErasureModel).record({
    _id: member.userId,
    email: member.email,
    tenantIds: [],
    reason: "self",
    stage: "modules",
    requestedAt: patch.deletedAt,
    tries: 0,
    nextTryAt: new Date(),
    ...patch,
  });
}

describe("[integration] a USER_DELETED handler that fails runs again", () => {
  beforeEach(resetDatabase);

  it("erases the member on the third try, without running again the handlers that succeeded or naming the member in a log (fails when a failure is only logged, or stops the handlers after it)", async () => {
    await registerUser({ owner: true });
    const member = await registerUser();
    await GetModel(MemberBadgeModel).insert({ memberId: member.userId });
    const calls = { failsTwice: 0, registeredAfter: 0 };
    const deletionDates = new Set<number | undefined>();
    const failsTwice: DeletionHandler = async ({
      userId,
      email,
      deletedAt,
    }) => {
      calls.failsTwice += 1;
      deletionDates.add(deletedAt?.getTime());
      if (calls.failsTwice <= 2) throw new Error(`cannot reach ${email}`);
      await eraseBadges(userId);
    };
    const registeredAfter: DeletionHandler = () => {
      calls.registeredAfter += 1;
    };
    const logged = captureErrors();
    try {
      await withHandlers([failsTwice, registeredAfter], async () => {
        const response = await authorizedClient(member.accessToken).post(
          ACCOUNT_DELETION,
          { password: member.password, confirmation: member.email },
        );
        expect(response.status, JSON.stringify(response.data)).to.equal(
          HTTP_OK,
        );
        expect(calls).to.deep.equal({ failsTwice: 1, registeredAfter: 1 });
        expect(await badgesOf(member.userId)).to.equal(1);

        await until(
          "the erasure finished",
          async () => (await erasuresLeft()) === 0,
        );
        await sleep(SETTLE_MS);
      });
    } finally {
      logged.restore();
    }

    expect(await badgesOf(member.userId)).to.equal(0);
    expect(calls).to.deep.equal({ failsTwice: 3, registeredAfter: 1 });
    expect([...deletionDates], "one deletion date on every try").to.have.length(
      1,
    );
    expect([...deletionDates][0]).to.be.a("number");
    const failures = logged.messages.filter((message) =>
      message.includes(member.userId),
    );
    expect(failures, "one line per failed try").to.have.length(2);
    expect(logged.messages.join("\n")).to.not.include(member.email);
  });

  it("drops the erasure of an account that still exists when its user did not ask for it, and runs no handler (fails when any stored erasure may delete an account)", async () => {
    await registerUser({ owner: true });
    const member = await registerUser();
    let ran = 0;
    const counts: DeletionHandler = () => {
      ran += 1;
    };
    await withHandlers([counts], async () => {
      await storeDueErasure(member, {
        deletedAt: new Date(),
        pendingHooks: [{ moduleId: "local", handler: "counts" }],
      });
      await until("the row dropped", async () => (await erasuresLeft()) === 0);
      await sleep(SETTLE_MS);
    });

    expect(ran).to.equal(0);
    expect(await GetModel(UserModel).get(member.userId)).to.not.equal(
      undefined,
    );
  });

  it("waits for a module that is no longer installed, then gives up 30 days after the deletion and forgets the member", async () => {
    const pendingHooks = [{ moduleId: REMOVED_MODULE, handler: "erase" }];
    const recent = { userId: "deleted-recently", email: "recent@gone.test" };
    const old = { userId: "deleted-long-ago", email: "old@gone.test" };
    const logged = captureErrors();
    try {
      await storeDueErasure(recent, {
        deletedAt: new Date(Date.now() - 29 * DAY_MS),
        pendingHooks,
      });
      await storeDueErasure(old, {
        deletedAt: new Date(Date.now() - 31 * DAY_MS),
        pendingHooks,
      });
      const erasures = GetModel(UserErasureModel);
      await until(
        "both rows tried",
        async () =>
          (await erasures.get(old.userId)) === undefined &&
          ((await erasures.get(recent.userId))?.tries ?? 0) > 0,
      );
      expect((await erasures.get(recent.userId))?.pendingHooks).to.deep.equal(
        pendingHooks,
      );
    } finally {
      logged.restore();
    }

    const givenUp = logged.messages.filter((message) =>
      message.includes(REMOVED_MODULE),
    );
    expect(givenUp).to.have.length(1);
    expect(givenUp[0]).to.include(old.userId).and.not.include(old.email);
  });
});

describe("[integration] an address a deleted member had before", () => {
  beforeEach(resetDatabase);

  it("erases the address the member joined under from the audit trail too (fails when the invitations forget it before the trail is searched)", async () => {
    const owner = await registerUser({ owner: true });
    const joined = "joined-under@test.local";
    const member = await registerUser({ email: joined });
    const email = `moved-${member.userId}@test.local`;
    await GetModel(UserModel).update(member.userId, { email });
    await new AuditEventModel(DEFAULT_TENANT_ID).append({
      tenantId: DEFAULT_TENANT_ID,
      table: "contacts",
      recordId: "contact-1",
      action: "update",
      changedFields: ["mail"],
      before: { mail: joined },
      after: { mail: email },
      actor: { kind: "user", id: owner.userId, name: "Owner" },
      origin: { surface: "dashboard" },
    });

    const deletion = await authorizedClient(member.accessToken).post(
      ACCOUNT_DELETION,
      { password: member.password, confirmation: email },
    );
    expect(deletion.status, JSON.stringify(deletion.data)).to.equal(HTTP_OK);
    await erasuresEnded();

    expect(await rawFieldsNaming([joined])).to.deep.equal([]);
  });
});

describe("[integration] a server asked to stop", () => {
  beforeEach(resetDatabase);

  it("starts no try while a retry is being claimed, and leaves it for later (fails when only the tries already running are stopped)", async () => {
    const ran: string[] = [];
    let endFirstTry = () => {};
    const firstTry = new Promise<void>((resolve) => {
      endFirstTry = resolve;
    });
    const recordsTry: DeletionHandler = async ({ userId }) => {
      ran.push(userId);
      if (userId === KEEPS_POLLER_BUSY.userId) await firstTry;
    };
    const due = {
      deletedAt: new Date(),
      pendingHooks: [{ moduleId: "local", handler: "recordsTry" }],
    };
    let stop = () => {};
    let claims = 0;
    const stopsOnClaim = ({ table, ids }: WriteEvent) => {
      if (table !== ERASURES || !ids?.includes(CLAIMED.userId)) return;
      claims += 1;
      stop();
    };

    await withHandlers([recordsTry], async () => {
      await storeDueErasure(KEEPS_POLLER_BUSY, due);
      await until("the server's own poller is busy", () => ran.length === 1);
      await storeDueErasure(CLAIMED, due);
      WriteObservers.register(stopsOnClaim);
      try {
        stop = startUserErasures(accountDeletionSteps);
        await until("the retry was claimed", () => claims > 0);
        await sleep(SETTLE_MS);
        expect(ran).to.deep.equal([KEEPS_POLLER_BUSY.userId]);
      } finally {
        WriteObservers.unregister(stopsOnClaim);
        stop();
        endFirstTry();
      }
      await until(
        "both erased later",
        async () => (await erasuresLeft()) === 0,
      );
    });

    expect(ran.filter((userId) => userId === CLAIMED.userId)).to.have.length(1);
  });
});
