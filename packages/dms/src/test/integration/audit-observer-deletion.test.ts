import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  TenantModel,
  tenantMembersTableName,
} from "@antelopejs/interface-dms/db";
import { GetRegisteredHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import { ERASED_AUDIT_ACTOR_ID } from "../../db/models";
import { eraseFromAuditTrails } from "../../hooks/audit-trail-erasure";
import { ERASED_MARKER_EMAIL } from "../attachment-host/observed-notes-deletion-hooks";
import { OBSERVED_NOTES_TABLE } from "../attachment-host/observed-notes";
import {
  auditEventsOfTable,
  auditEventsOfTenant,
  waitForTableAuditEvents,
} from "../helpers/audit-events";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { addMember } from "../helpers/member-action-fixtures";

const HTTP_OK = 200;
const SETTLE_MS = 300;
const WORKSPACE = "audit-erased-member-workspace";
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
    await waitForTableAuditEvents(OBSERVED_NOTES_TABLE, 1);
    await waitForTableAuditEvents(tenantMembersTableName, 1, WORKSPACE);
    await waitForTableAuditEvents(tenantMembersTableName, 1);
    await settle();
  });

  it("runs the module's handler after the DMS erased the member, as a module installed beside it does", () => {
    const handlers = GetRegisteredHooks(Hook.USER_DELETED);
    const erasure = handlers.findIndex(
      ({ handler }) => handler === eraseFromAuditTrails,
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
      ...(await auditEventsOfTable(tenantMembersTableName)),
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
