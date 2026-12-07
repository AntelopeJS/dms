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

/** `value` as a postgres row reads it back: an unset column is `null`, not absent. */
function readBackWithNull<T extends object>(value: T, column: keyof T): T {
  return Object.defineProperty({ ...value }, column, { value: null });
}

describe("[unit] audit log rows of an event a store read back with nulls", () => {
  it("lists an event whose recordLabel is null with an empty record title", () => {
    const event = readBackWithNull(
      eventOn({ title: "Tasks", path: "/work" }),
      "recordLabel",
    );
    expect(auditLogRowOf(event, "en").recordTitle).to.equal("");
  });

  it("lists an event whose page path is null with no record link", () => {
    const page = readBackWithNull({ title: "Tasks", path: "/work" }, "path");
    expect(auditLogRowOf(eventOn(page), "en").recordUrl).to.equal("");
  });
});
