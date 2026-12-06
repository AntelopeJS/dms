import { expect } from "chai";
import type { StoredAuditEvent } from "@antelopejs/interface-dms/audit-trail";
import { auditLogRowOf } from "../../../pages/settings/workspace";

function eventOn(page: StoredAuditEvent["page"]): StoredAuditEvent {
  return {
    id: "e1",
    tenantId: "default",
    table: "tasks",
    recordId: "r 1",
    action: "update",
    changedFields: [],
    actor: { id: "u1", name: "Ada", kind: "user" },
    origin: { surface: "dashboard" },
    at: new Date("2026-12-06T10:00:00Z"),
    page,
  };
}

describe("[unit] audit log record link", () => {
  it("names the table view's own record key, so a page with several tables opens the right one", () => {
    const row = auditLogRowOf(
      eventOn({ title: "Tasks", path: "/work", tableId: "tasks" }),
      "en",
    );
    expect(row.recordUrl).to.equal("/work?tasks.record=r+1");
  });

  it("keeps the bare key for an event recorded without a table key", () => {
    const row = auditLogRowOf(eventOn({ title: "Tasks", path: "/work" }), "en");
    expect(row.recordUrl).to.equal("/work?record=r+1");
  });
});
