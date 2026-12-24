import { runWithRequestPrincipal } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  type AuditEvent,
  type AuditSource,
  RecordAuditEvents,
} from "@antelopejs/interface-dms/audit-trail";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  RoleModel,
  TenantModel,
  tenantMembersTableName,
} from "@antelopejs/interface-dms/db";
import {
  ExecuteHooks,
  GetRegisteredHooks,
  Hook,
} from "@antelopejs/interface-dms/hooks";
import { fixedAuditPrincipal } from "@antelopejs/interface-dms/internal/audit-principal";
import { runTenantLifecycleOperation } from "@antelopejs/interface-dms/tenant-lifecycle";
import { expect } from "chai";
import {
  ERASED_AUDIT_ACTOR_ID,
  recordInBackground,
  settleObservedWrites,
} from "../../db";
import { eraseFromAuditTrails } from "../../hooks";
import {
  DELETED_MARKER_TENANT,
  ERASED_MARKER_EMAIL,
} from "../attachment-host/observed-notes-deletion-hooks";
import {
  OBSERVED_TENANT_NOTES_TABLE,
  ObservedTenantNoteModel,
} from "../attachment-host/observed-notes-table";
import { OBSERVED_NOTES_TABLE } from "../attachment-host/observed-notes";
import {
  auditEventsOf,
  auditEventsOfTable,
  auditEventsOfTenant,
  waitForTableAuditEvents,
} from "../helpers/audit-events";
import { authorizedClient, registerUser } from "../helpers/auth";
import { erasuresEnded, resetDatabase } from "../helpers/db";
import { captureErrors } from "../helpers/logging";
import { addMember } from "../helpers/member-action-fixtures";

const HTTP_OK = 200;
const SETTLE_MS = 300;
/** The default workspace holds two invitation joins and the leaving member's membership delete. */
const DEFAULT_MEMBER_EVENTS = 3;
const WORKSPACE = "audit-erased-member-workspace";
const REFUSED_WORKSPACE = "audit-refused-deletion-workspace";
const DELETER: AuditSource = {
  tenantId: DEFAULT_TENANT_ID,
  actor: { kind: "user", id: "deleter", name: "Deleter" },
  origin: { surface: "dashboard" },
};
const LATE_TABLE = "audit-late-records";
const WRITTEN_TABLE = "audit-written-records";
const LATE_MS = 200;
const ACCOUNT_DELETION = "/dms/pages/settings/user/profile/account-deletion";

const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

describe("[integration] a member who deletes their account leaves the audit trail", () => {
  let memberId: string;

  before(async () => {
    await resetDatabase();
    const owner = await registerUser({ owner: true, name: "Owner" });
    const member = await registerUser({
      email: ERASED_MARKER_EMAIL,
      name: "Leaving Member",
    });
    memberId = member.userId;
    await GetModel(TenantModel)
      .table.insert({ _id: WORKSPACE, name: "Erased member workspace" })
      .run();
    await addMember(WORKSPACE, owner.userId, [], true);
    await addMember(WORKSPACE, memberId, []);

    const response = await authorizedClient(member.accessToken).post(
      ACCOUNT_DELETION,
      { password: member.password, confirmation: member.email },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    await erasuresEnded();
    await waitForTableAuditEvents(OBSERVED_NOTES_TABLE, 1);
    await waitForTableAuditEvents(tenantMembersTableName, 1, WORKSPACE);
    await waitForTableAuditEvents(
      tenantMembersTableName,
      DEFAULT_MEMBER_EVENTS,
    );
    await settle();
  });

  it("runs the module's handler after the DMS erased the member, as a module installed beside it does", () => {
    const handlers = GetRegisteredHooks(Hook.USER_DELETED);
    const erasure = handlers.findIndex(
      ({ handler }) => handler.name === "eraseFromAuditTrails",
    );
    const hostHandler = handlers.findIndex(
      ({ moduleId }) => moduleId === "attachment-host",
    );
    expect(erasure, "the DMS's erasure handler").to.be.at.least(0);
    expect(
      hostHandler,
      "a module handler registered before the erasure, which the erasure sweeps",
    ).to.be.greaterThan(erasure);
  });

  it("names the member in no event of the workspace they left or of the default one", async () => {
    for (const tenantId of [WORKSPACE, DEFAULT_TENANT_ID]) {
      const events = await auditEventsOfTenant(tenantId);
      expect(events, `events of ${tenantId}`).to.not.have.length(0);
      for (const event of events) {
        expect(
          event.actor.id,
          `an event of ${event.table} in ${tenantId} that kept the deleted member`,
        ).to.not.equal(memberId);
        expect(event.actor.name).to.not.equal("Leaving Member");
        expect(event.origin.ip, "the deleted member's address").to.equal(
          undefined,
        );
        expect(event.origin.userAgent, "the deleted member's browser").to.equal(
          undefined,
        );
      }
    }
  });

  it("records the membership deletes and a module handler's write as the erased member", async () => {
    const written = [
      ...(await auditEventsOfTable(tenantMembersTableName, WORKSPACE)),
      ...(await auditEventsOfTable(tenantMembersTableName)).filter(
        ({ action }) => action === "delete",
      ),
      ...(await auditEventsOfTable(OBSERVED_NOTES_TABLE)),
    ];
    expect(written).to.have.length(3);
    for (const event of written) {
      expect(
        event.actor,
        `${event.table} recorded as the member who was deleted`,
      ).to.deep.equal({ kind: "user", id: ERASED_AUDIT_ACTOR_ID, name: "" });
      expect(event.origin).to.deep.equal({ surface: "dashboard" });
    }
  });
});

describe("[integration] a member who deletes their account leaves what the audit trail says was written", () => {
  const writtenBy = (
    actor: AuditSource["actor"],
    recordId: string,
    written: Pick<AuditEvent, "before" | "after" | "recordLabel">,
  ): AuditEvent => ({
    tenantId: DEFAULT_TENANT_ID,
    table: WRITTEN_TABLE,
    recordId,
    action: "update",
    changedFields: ["assignee"],
    actor,
    origin: { surface: "dashboard" },
    ...written,
  });

  it("names them nowhere, and leaves what names another member (fails when only the actor is erased, or a name they never wrote under is looked for after their account is gone)", async () => {
    await resetDatabase();
    await registerUser({ owner: true, name: "Owner" });
    const member = await registerUser({ name: "Quiet Member" });
    const stays = await registerUser({ name: "Other Member" });
    const actor = { kind: "user", id: stays.userId, name: "Other Member" };
    const source = { kind: "user", id: actor.id, name: actor.name } as const;
    await RecordAuditEvents([
      writtenBy(source, member.userId, {
        before: { name: "Quiet Member", email: member.email },
        recordLabel: "Quiet Member",
      }),
      writtenBy(source, "assignment", {
        before: { assignee: "Quiet Member" },
        after: { assignee: "Other Member", assigneeId: stays.userId },
      }),
    ]);

    const response = await authorizedClient(member.accessToken).post(
      ACCOUNT_DELETION,
      { password: member.password, confirmation: member.email },
    );
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    await erasuresEnded();

    const events = await waitForTableAuditEvents(WRITTEN_TABLE, 2);
    const trail = JSON.stringify(await auditEventsOfTenant(DEFAULT_TENANT_ID));
    for (const named of ["Quiet Member", member.email, member.userId]) {
      expect(trail).to.not.include(named);
    }
    const assignment = events.find(({ recordId }) => recordId === "assignment");
    expect(assignment).to.deep.include({
      actor: source,
      before: { assignee: ERASED_AUDIT_ACTOR_ID },
      after: { assignee: "Other Member", assigneeId: stays.userId },
    });
  });
});

describe("[integration] a deleted member's name stays in a workspace they never joined", () => {
  const written = (tenantId: string): AuditEvent => ({
    tenantId,
    table: WRITTEN_TABLE,
    recordId: "payment-1",
    action: "update",
    changedFields: ["method"],
    actor: DELETER.actor,
    origin: DELETER.origin,
    before: { method: "Bank Transfer", city: "Paris" },
    after: { method: "Paid by Bank Transfer", city: "Lyon" },
  });

  it("keeps the values there, and erases them where the member took part (fails when a name the member chose rewrites every workspace)", async () => {
    await resetDatabase();
    await registerUser({ owner: true, name: "Owner" });
    const fullName = await registerUser({ name: "Bank Transfer" });
    const oneWord = await registerUser({ name: "Paris" });
    await GetModel(TenantModel)
      .table.insert({ _id: WORKSPACE, name: "Never joined" })
      .run();
    await RecordAuditEvents([written(WORKSPACE), written(DEFAULT_TENANT_ID)]);
    await waitForTableAuditEvents(WRITTEN_TABLE, 1, WORKSPACE);

    for (const member of [fullName, oneWord]) {
      const response = await authorizedClient(member.accessToken).post(
        ACCOUNT_DELETION,
        { password: member.password, confirmation: member.email },
      );
      expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    }
    await erasuresEnded();

    const [elsewhere] = await auditEventsOfTable(WRITTEN_TABLE, WORKSPACE);
    expect(elsewhere).to.deep.include({
      before: { method: "Bank Transfer", city: "Paris" },
      after: { method: "Paid by Bank Transfer", city: "Lyon" },
    });
    const [joined] = await auditEventsOfTable(WRITTEN_TABLE);
    expect(joined).to.deep.include({
      before: { method: ERASED_AUDIT_ACTOR_ID, city: "Paris" },
      after: { method: `Paid by ${ERASED_AUDIT_ACTOR_ID}`, city: "Lyon" },
    });
  });
});

describe("[integration] a deleted workspace leaves no event in the audit trail", () => {
  const deleteWorkspace = (tenantId: string) =>
    runWithRequestPrincipal(fixedAuditPrincipal(DELETER), () =>
      ExecuteHooks(Hook.TENANT_DELETED, tenantId),
    );

  beforeEach(async () => {
    await resetDatabase();
    await GetModel(TenantModel)
      .table.insert([
        { _id: DELETED_MARKER_TENANT, name: "Deleted workspace" },
        { _id: REFUSED_WORKSPACE, name: "Refused workspace" },
      ])
      .run();
    await GetModel(RoleModel, DELETED_MARKER_TENANT).insert({
      name: "Editor",
      permissions: [],
    });
  });

  it("drops what the deletion and the module handlers after it write, even when a member's request runs it", async () => {
    await deleteWorkspace(DELETED_MARKER_TENANT);

    expect(
      await GetModel(ObservedTenantNoteModel, DELETED_MARKER_TENANT).getAll(),
      "the module handler that writes a row of the deleted workspace",
    ).to.have.length(1);
    expect(await auditEventsOfTenant(DELETED_MARKER_TENANT)).to.deep.equal([]);
    await settle();
    expect(
      await auditEventsOfTenant(DELETED_MARKER_TENANT),
      "an observer that records the writes the purge cannot see coming",
    ).to.deep.equal([]);
  });

  it("records a workspace again once a workspace of the same id is provisioned", async () => {
    await deleteWorkspace(DELETED_MARKER_TENANT);
    await ExecuteHooks(Hook.TENANT_BEING_PROVISIONED, {
      tenantId: DELETED_MARKER_TENANT,
      extras: {},
    });

    await runWithRequestPrincipal(fixedAuditPrincipal(DELETER), () =>
      GetModel(ObservedTenantNoteModel, DELETED_MARKER_TENANT).insert({
        title: "A new workspace under the old id",
      }),
    );

    const events = await waitForTableAuditEvents(
      OBSERVED_TENANT_NOTES_TABLE,
      1,
      DELETED_MARKER_TENANT,
    );
    expect(
      events[0].actor.id,
      "a workspace id left marked as deleted for the life of the process",
    ).to.equal(DELETER.actor.id);
  });

  it("keeps recording a workspace whose deletion was refused", async () => {
    const entered = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const paused = runTenantLifecycleOperation(REFUSED_WORKSPACE, async () => {
      entered.resolve();
      await resume.promise;
    });
    await entered.promise;
    const logged = captureErrors();
    let refusal: unknown;
    try {
      await deleteWorkspace(REFUSED_WORKSPACE).catch((error: unknown) => {
        refusal = error;
      });
    } finally {
      logged.restore();
      resume.resolve();
      await paused;
    }
    expect(
      refusal,
      "the deletion the lifecycle barrier refuses",
    ).to.be.instanceOf(Error);

    await runWithRequestPrincipal(fixedAuditPrincipal(DELETER), () =>
      GetModel(ObservedTenantNoteModel, REFUSED_WORKSPACE).insert({
        title: "Still a workspace",
      }),
    );

    const events = await waitForTableAuditEvents(
      OBSERVED_TENANT_NOTES_TABLE,
      1,
      REFUSED_WORKSPACE,
    );
    expect(
      events[0].actor.id,
      "a workspace left marked as deleted after its cleanup threw",
    ).to.equal(DELETER.actor.id);
  });
});

describe("[integration] a deletion reaches the events still being recorded in the background", () => {
  function recordLate(tenantId: string, recordId: string): void {
    const stored = new Promise((resolve) => setTimeout(resolve, LATE_MS)).then(
      () =>
        RecordAuditEvents([
          {
            ...DELETER,
            tenantId,
            table: LATE_TABLE,
            recordId,
            action: "action",
            changedFields: [],
          },
        ]),
    );
    recordInBackground("record a late event", stored);
  }

  beforeEach(resetDatabase);

  it("removes a deleted member from them", async () => {
    recordLate(DEFAULT_TENANT_ID, "late");

    await eraseFromAuditTrails({
      userId: DELETER.actor.id,
      email: "",
      tenantIds: [],
    });
    await settleObservedWrites();

    const events = await auditEventsOf(LATE_TABLE, "late");
    expect(
      events.map(({ actor }) => actor.id),
      "an erasure that runs before the event it should erase is stored",
    ).to.deep.equal([ERASED_AUDIT_ACTOR_ID]);
  });

  it("drops the ones of a deleted workspace", async () => {
    recordLate(DELETED_MARKER_TENANT, "late");

    await ExecuteHooks(Hook.TENANT_DELETED, DELETED_MARKER_TENANT);
    await settleObservedWrites();

    expect(
      await auditEventsOf(LATE_TABLE, "late", DELETED_MARKER_TENANT),
      "a purge that runs before the event it should drop is stored",
    ).to.deep.equal([]);
  });
});
