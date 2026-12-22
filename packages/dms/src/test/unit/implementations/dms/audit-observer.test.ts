import type {
  WriteEvent,
  WriteOperation,
} from "@antelopejs/interface-database";
import { runWithRequestPrincipal } from "@antelopejs/interface-api";
import type { AuditSource } from "@antelopejs/interface-dms/audit-trail";
import {
  CORE_SCHEMA_NAME,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { settleObservedWrites } from "../../../../db";
import {
  isObservedTable,
  observedEventsOf,
  recordObservedWrite,
} from "../../../../implementations/dms/audit-observer";
import { captureErrors } from "../../../helpers/logging";

const SOURCE: AuditSource = {
  tenantId: "source-tenant",
  actor: { kind: "user", id: "member-1", name: "Member" },
  origin: { surface: "dashboard" },
};
const AT = new Date("2026-01-02T03:04:05.000Z");
const FAILURE_LOG = /the audit trail could not/;
const LOG_WAIT_MS = 2000;
const POLL_MS = 10;
const SETTLE_WAIT_MS = 50;

function write(overrides: Partial<WriteEvent> = {}): WriteEvent {
  return {
    schema: CORE_SCHEMA_NAME,
    instance: undefined,
    table: "module_notes",
    operation: "update",
    ids: ["note-1"],
    fields: ["title"],
    ...overrides,
  };
}

async function untilLogged(messages: string[]): Promise<void> {
  const deadline = Date.now() + LOG_WAIT_MS;
  while (!messages.some((message) => FAILURE_LOG.test(message))) {
    if (Date.now() > deadline) break;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

describe("[unit] observedEventsOf", () => {
  const ACTIONS: [WriteOperation, string][] = [
    ["insert", "create"],
    ["upsert", "update"],
    ["update", "update"],
    ["replace", "update"],
    ["delete", "delete"],
  ];

  for (const [operation, action] of ACTIONS) {
    it(`records a ${operation} as a ${action}`, () => {
      const [event] = observedEventsOf(write({ operation }), SOURCE, AT);
      expect(event.action).to.equal(action);
    });
  }

  it("records one event per written row, each naming the write's fields", () => {
    const events = observedEventsOf(
      write({ ids: ["a", "b", "c"], fields: ["title", "status"] }),
      SOURCE,
      AT,
    );
    expect(events.map((event) => event.recordId)).to.deep.equal([
      "a",
      "b",
      "c",
    ]);
    for (const event of events) {
      expect(event.changedFields).to.deep.equal(["title", "status"]);
    }
  });

  it("records one event with no row id for a write that names no row", () => {
    const events = observedEventsOf(
      write({ ids: undefined, fields: undefined }),
      SOURCE,
      AT,
    );
    expect(events).to.have.length(1);
    expect(events[0].recordId).to.equal("");
    expect(events[0].changedFields).to.deep.equal([]);
  });

  it("records an update that set no field, one event per written row", () => {
    const events = observedEventsOf(
      write({ operation: "update", ids: ["a", "b"], fields: [] }),
      SOURCE,
      AT,
    );
    expect(
      events.map(({ recordId, action }) => [recordId, action]),
      "an observer that drops a write whose fields are empty",
    ).to.deep.equal([
      ["a", "update"],
      ["b", "update"],
    ]);
    for (const event of events) {
      expect(event.changedFields).to.deep.equal([]);
    }
  });

  it("names no changed field for a delete", () => {
    const [event] = observedEventsOf(
      write({ operation: "delete", fields: [] }),
      SOURCE,
      AT,
    );
    expect(event.changedFields).to.deep.equal([]);
  });

  it("attributes the event to the source, the table and the time the observer saw", () => {
    const [event] = observedEventsOf(write(), SOURCE, AT);
    expect(event).to.deep.equal({
      tenantId: "source-tenant",
      table: "module_notes",
      recordId: "note-1",
      action: "update",
      changedFields: ["title"],
      actor: SOURCE.actor,
      origin: SOURCE.origin,
      at: AT,
    });
  });

  it("files a write of a tenant schema under the instance it wrote to, not the caller's tenant", () => {
    const [event] = observedEventsOf(
      write({ schema: TENANT_SCHEMA_NAME, instance: "other-tenant" }),
      SOURCE,
      AT,
    );
    expect(event.tenantId).to.equal("other-tenant");
  });

  it("files a tenant-schema write that names no instance under the caller's tenant", () => {
    const [event] = observedEventsOf(
      write({ schema: TENANT_SCHEMA_NAME, instance: undefined }),
      SOURCE,
      AT,
    );
    expect(event.tenantId).to.equal(SOURCE.tenantId);
  });

  it("files a write of any other schema under the caller's tenant, whatever its instance", () => {
    const [event] = observedEventsOf(
      write({ schema: CORE_SCHEMA_NAME, instance: "ignored" }),
      SOURCE,
      AT,
    );
    expect(event.tenantId).to.equal(SOURCE.tenantId);
  });
});

describe("[unit] isObservedTable", () => {
  it("leaves out the audit trail itself, or it would record its own inserts", () => {
    expect(isObservedTable(TENANT_SCHEMA_NAME, "audit_events")).to.equal(false);
  });

  it("leaves out the DMS's bookkeeping tables, in both schemas", () => {
    expect(isObservedTable(CORE_SCHEMA_NAME, "users")).to.equal(false);
    expect(isObservedTable(CORE_SCHEMA_NAME, "sessions")).to.equal(false);
    expect(
      isObservedTable(TENANT_SCHEMA_NAME, "mcp_action_proposals"),
    ).to.equal(false);
    expect(isObservedTable(TENANT_SCHEMA_NAME, "tenant_lifecycle")).to.equal(
      false,
    );
  });

  it("observes the tables that administer a workspace", () => {
    for (const table of [
      "roles",
      "tenant_members",
      "user_invites",
      "agent_action_settings",
      "ai_exclusions",
    ]) {
      expect(isObservedTable(TENANT_SCHEMA_NAME, table), table).to.equal(true);
    }
  });

  it("observes a module's table, whatever its schema", () => {
    expect(isObservedTable(CORE_SCHEMA_NAME, "module_notes")).to.equal(true);
    expect(isObservedTable("module-schema", "module_notes")).to.equal(true);
  });

  it("observes a table that shares a name with a bookkeeping table of the other schema", () => {
    expect(isObservedTable(CORE_SCHEMA_NAME, "audit_events")).to.equal(true);
    expect(isObservedTable("module-schema", "users")).to.equal(true);
  });
});

describe("[unit] recordObservedWrite", () => {
  it("does nothing outside a request, a cron and an automation", () => {
    const logged = captureErrors();
    try {
      expect(() => recordObservedWrite(write())).to.not.throw();
      expect(logged.messages).to.deep.equal([]);
    } finally {
      logged.restore();
    }
  });

  it("never throws into the write when reading the principal fails, and logs it", () => {
    const logged = captureErrors();
    const principal = {
      id: "broken",
      get auditSource(): never {
        throw new Error("principal unreadable");
      },
    };
    try {
      expect(() =>
        runWithRequestPrincipal(principal, () => recordObservedWrite(write())),
      ).to.not.throw();
      expect(
        logged.messages.some((message) => FAILURE_LOG.test(message)),
      ).to.equal(true);
    } finally {
      logged.restore();
    }
  });

  it("never throws into the write when resolving the source fails, and logs it", async () => {
    const logged = captureErrors();
    const principal = {
      id: "failing",
      auditSource: () => Promise.reject(new Error("user lookup failed")),
    };
    try {
      expect(() =>
        runWithRequestPrincipal(principal, () => recordObservedWrite(write())),
      ).to.not.throw();
      await untilLogged(logged.messages);
      expect(
        logged.messages.some((message) => FAILURE_LOG.test(message)),
      ).to.equal(true);
    } finally {
      logged.restore();
    }
  });
});

describe("[unit] settleObservedWrites", () => {
  it("waits for a recording that has not resolved its source, and answers once it logged its failure", async () => {
    const logged = captureErrors();
    const source = Promise.withResolvers<AuditSource>();
    const principal = { id: "slow", auditSource: () => source.promise };
    try {
      runWithRequestPrincipal(principal, () => recordObservedWrite(write()));
      let settled = false;
      const settling = settleObservedWrites().then(() => {
        settled = true;
      });

      await new Promise((resolve) => setTimeout(resolve, SETTLE_WAIT_MS));
      expect(
        settled,
        "a settle that answers while a recording is still pending",
      ).to.equal(false);

      source.reject(new Error("user lookup failed"));
      await settling;
      expect(
        logged.messages.some((message) => FAILURE_LOG.test(message)),
        "a settle that answers before the recording finished",
      ).to.equal(true);
    } finally {
      logged.restore();
    }
  });
});
