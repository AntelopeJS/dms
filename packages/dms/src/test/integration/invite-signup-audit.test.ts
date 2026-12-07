import { tenantMembersTableName } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import {
  auditEventsOfTable,
  waitForTableAuditEvents,
} from "../helpers/audit-events";
import { registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const NEW_MEMBER_NAME = "Invited Member";

describe("[integration] joining a workspace through an invitation is audited", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("records one membership event that names the new member as its actor", async () => {
    const member = await registerUser({ name: NEW_MEMBER_NAME });
    await waitForTableAuditEvents(tenantMembersTableName, 1);
    const events = await auditEventsOfTable(tenantMembersTableName);
    expect(events).to.have.length(1);
    expect(events[0].actor).to.deep.equal({
      kind: "user",
      id: member.userId,
      name: NEW_MEMBER_NAME,
    });
    expect(events[0].origin).to.deep.equal({ surface: "dashboard" });
  });
});
