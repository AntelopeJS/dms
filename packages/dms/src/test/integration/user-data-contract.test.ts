import { RunWithResponsibleModule } from "@antelopejs/interface-core";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { RecordAuditEvents } from "@antelopejs/interface-dms/audit-trail";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  Hook,
  type HookHandler,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import {
  assertUserDataContract,
  type UserDataContract,
} from "@antelopejs/interface-dms/user-data-contract";
import {
  GetEventRollup,
  GetEventStream,
} from "@antelopejs/interface-event-store";
import { expect } from "chai";
import {
  MemberBadge,
  MemberBadgeModel,
  MemberVisit,
  MemberVisitDays,
} from "../attachment-host/member-visits";
import { resetDatabase } from "../helpers/db";

const CHECK_TIMEOUT_MS = 30_000;
const ONE_WAIT_MS = 5_000;
const HOST_WITHOUT_EVENT_STORE = "reload-host";
const WORKSPACES = [DEFAULT_TENANT_ID, "user-data-contract-workspace"];
const PAST_DAY = new Date("2026-01-05T00:00:00Z");
const ERASED_MEMBER = "erased";
const VISITS_MODULE_ID = "member-visits";

const visitsModule: UserDataContract = {
  userData: "erased",
  tables: [MemberBadge],
  store: async ({ userId, tenantId }) => {
    await GetModel(MemberBadgeModel).insert({ memberId: userId });
    for (const workspace of WORKSPACES) {
      await GetEventStream(MemberVisit, workspace).append([
        { at: new Date(), memberId: userId },
      ]);
    }
    await GetEventRollup(MemberVisitDays, tenantId).restore([
      { start: PAST_DAY, member: userId, visits: 3 },
    ]);
  },
};

const eraseBadges: HookHandler<Hook.USER_DELETED> = async ({ userId }) => {
  await GetModel(MemberBadgeModel)
    .table.filter((row) => row.key("memberId").eq(userId))
    .delete()
    .run();
};

const eraseVisits: HookHandler<Hook.USER_DELETED> = async ({ userId }) => {
  for (const workspace of WORKSPACES) {
    await GetEventStream(MemberVisit, workspace).rewrite({
      filter: [{ field: "memberId", op: "eq", value: userId }],
      set: { memberId: ERASED_MEMBER },
    });
  }
};

const exportVisits: HookHandler<Hook.TENANT_DATA_EXPORT> = async (tenantId) => {
  const pages = await Array.fromAsync(
    GetEventStream(MemberVisit, tenantId).export({}),
  );
  return { moduleId: VISITS_MODULE_ID, data: pages.flat() };
};

const exportNoVisits: HookHandler<Hook.TENANT_DATA_EXPORT> = async () => ({
  moduleId: VISITS_MODULE_ID,
  data: [],
});

async function findingsOf(
  contract: UserDataContract,
  handlers: HookHandler<Hook.USER_DELETED>[] = [],
  exportTenant = exportVisits,
): Promise<string[]> {
  for (const handler of handlers) RegisterHook(Hook.USER_DELETED, handler);
  RegisterHook(Hook.TENANT_DATA_EXPORT, exportTenant);
  try {
    await assertUserDataContract(contract);
    return [];
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return error.message.split("\n").slice(1);
  } finally {
    for (const handler of handlers) UnregisterHook(Hook.USER_DELETED, handler);
    UnregisterHook(Hook.TENANT_DATA_EXPORT, exportTenant);
  }
}

describe("[integration] assertUserDataContract reads the event streams", function () {
  this.timeout(CHECK_TIMEOUT_MS);

  beforeEach(resetDatabase);

  it("names the stream and the field of an event and of a kept row that a module leaves behind", async () => {
    expect(
      await findingsOf(visitsModule, [eraseBadges]),
      "a check that reads tables only",
    ).to.have.members([
      "- event stream member_visits.memberId still names the deleted user after USER_DELETED",
      "- event stream member_visits.memberId still names the deleted user after USER_DELETED",
      "- event stream member_visits.member_visit_days.member still names the deleted user after USER_DELETED",
    ]);
  });

  it("passes the module once it erases its log and exports it", async () => {
    expect(
      await findingsOf(visitsModule, [eraseBadges, eraseVisits]),
    ).to.deep.equal([]);
  });

  it("names the stream that a TENANT_DATA_EXPORT handler skips", async () => {
    const findings = await findingsOf(
      visitsModule,
      [eraseBadges, eraseVisits],
      exportNoVisits,
    );
    expect(
      findings,
      "a check that looks for table rows only in the export",
    ).to.have.length(1);
    expect(findings[0]).to.match(
      /^- event stream member_visits has 1 of its 1 events of tenant default missing from the tenant export, such as \S+$/,
    );
  });

  it("checks the tables of a module that does not depend on the event store without a wait", async () => {
    const badgesModule: UserDataContract = {
      userData: "erased",
      tables: [MemberBadge],
      store: async ({ userId }) => {
        await GetModel(MemberBadgeModel).insert({ memberId: userId });
      },
    };
    const startedAt = Date.now();
    await RunWithResponsibleModule(HOST_WITHOUT_EVENT_STORE, async () => {
      expect(await findingsOf(badgesModule)).to.deep.equal([
        "- member-badges.memberId still names the deleted user after USER_DELETED",
      ]);
      await resetDatabase();
      expect(await findingsOf(badgesModule, [eraseBadges])).to.deep.equal([]);
    });
    expect(
      Date.now() - startedAt,
      "a check that makes every module wait for events",
    ).to.be.below(ONE_WAIT_MS);
  });

  it("fails on the values the DMS's own audit trail keeps, and on nothing it erases", async () => {
    expect(
      await findingsOf({
        userData: "erased",
        tables: [],
        store: async ({ userId, name, tenantId }) => {
          await RecordAuditEvents([
            {
              tenantId,
              table: "user-data-contract-records",
              recordId: "record-1",
              action: "update",
              changedFields: ["owner"],
              actor: { kind: "user", id: userId, name },
              origin: { surface: "dashboard" },
              before: { owner: name },
              after: { owner: userId },
            },
          ]);
        },
      }),
      "a check that skips the values, or an erasure that leaves the actor",
    ).to.have.members([
      "- event stream audit_events.after.owner still names the deleted user after USER_DELETED",
      "- event stream audit_events.before.owner still names the deleted user after USER_DELETED",
    ]);
  });
});
