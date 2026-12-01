import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AuditEvent } from "@antelopejs/interface-dms/audit-trail";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { assertAuditConfig, type Config, getConfig } from "../../../config";
import { runPurgeAuditEvents } from "../../../crons";
import { AuditEventModel } from "../../../db/models";
import { exportAuditTrail } from "../../../hooks";

const DAY_MS = 24 * 60 * 60 * 1000;
const TABLE = "audit-events-unit";

function eventAt(tenantId: string, recordId: string, at: Date): AuditEvent {
  return {
    tenantId,
    table: TABLE,
    recordId,
    action: "update",
    changedFields: ["name"],
    actor: { kind: "user", id: "audit-unit-user", name: "Unit" },
    origin: { surface: "dashboard" },
    at,
  };
}

async function recordIds(tenantId: string): Promise<string[]> {
  const { events } = await GetModel(AuditEventModel, tenantId).page({
    tenantId,
    table: TABLE,
    limit: 100,
  });
  return events.map((event) => event.recordId).sort();
}

describe("[unit] audit events — retention purge", () => {
  const tenantId = DEFAULT_TENANT_ID;
  const now = new Date();
  let configured: number | undefined;

  before(() => {
    configured = getConfig().audit?.retentionDays;
    getConfig().audit = { retentionDays: 30 };
  });

  after(() => {
    getConfig().audit = { retentionDays: configured };
  });

  it("deletes the events older than the retention and keeps the rest", async () => {
    const model = GetModel(AuditEventModel, tenantId);
    await model.append(
      eventAt(tenantId, "expired", new Date(now.getTime() - 31 * DAY_MS)),
    );
    await model.append(
      eventAt(tenantId, "kept", new Date(now.getTime() - 29 * DAY_MS)),
    );

    await runPurgeAuditEvents(now);

    expect(await recordIds(tenantId)).to.deep.equal(["kept"]);
  });
});

describe("[unit] audit events — tenant lifecycle", () => {
  it("drops every event of a deleted tenant and none of another's", async () => {
    const deleted = "audit-deleted-tenant";
    const other = "audit-other-tenant";
    await GetModel(AuditEventModel, deleted).append(
      eventAt(deleted, "gone", new Date()),
    );
    await GetModel(AuditEventModel, other).append(
      eventAt(other, "stays", new Date()),
    );

    await ExecuteHooks(Hook.TENANT_DELETED, deleted);

    expect(await recordIds(deleted)).to.deep.equal([]);
    expect(await recordIds(other)).to.deep.equal(["stays"]);
  });

  it("writes the tenant's events to its data export", async () => {
    const tenantId = "audit-export-tenant";
    const model = GetModel(AuditEventModel, tenantId);
    await model.append(eventAt(tenantId, "first", new Date(Date.now() - 1000)));
    await model.append(eventAt(tenantId, "second", new Date()));
    const entries = new Map<string, JsonValue>();

    await exportAuditTrail(
      tenantId,
      {
        addJson: async (path, data) => {
          entries.set(path, data);
        },
      },
      new AbortController().signal,
    );

    expect([...entries.keys()]).to.deep.equal(["audit-events/1.json"]);
    const exported = entries.get("audit-events/1.json");
    expect(exported).to.be.an("array").with.length(2);
    expect(exported).to.have.nested.property("[0].recordId", "second");
    expect(exported).to.have.nested.property("[1].recordId", "first");
  });
});

describe("[unit] audit events — retention configuration", () => {
  it("refuses a retention that is not a positive number of days", () => {
    for (const retentionDays of [0, -1, Number.NaN, Infinity]) {
      const config: Config = { audit: { retentionDays } };
      expect(() => assertAuditConfig(config), String(retentionDays)).to.throw(
        /audit\.retentionDays/,
      );
    }
  });

  it("accepts no retention and a positive one", () => {
    expect(() => assertAuditConfig({})).not.to.throw();
    expect(() =>
      assertAuditConfig({ audit: { retentionDays: 30 } }),
    ).not.to.throw();
  });
});
