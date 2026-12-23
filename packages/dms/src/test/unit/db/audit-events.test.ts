import { Schema } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  ApplyEventRetention,
  GetEventStream,
} from "@antelopejs/interface-event-store";
import {
  AUDIT_EVENT_COUNT_LIMIT,
  type AuditEvent,
  RecordAuditEvents,
} from "@antelopejs/interface-dms/audit-trail";
import {
  DEFAULT_TENANT_ID,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { MongoClient } from "mongodb";
import { assertAuditConfig, type Config, getConfig } from "../../../config";
import {
  AuditEventModel,
  auditEventsTableName,
  ERASED_AUDIT_ACTOR_ID,
} from "../../../db";
import { eraseFromAuditTrails, exportAuditTrail } from "../../../hooks";
import { ObservedNoteView } from "../../attachment-host/observed-notes-stream";

const DAY_MS = 24 * 60 * 60 * 1000;
const TABLE = "audit-events-unit";
const EVENTS_PER_EXPORT_ENTRY = 1000;
const PROFILE_ALL = 2;
const PROFILE_OFF = 0;
const AUDIT_COLLECTION_SUFFIX = "audit_events";
const OTHER_EVENTS = 300;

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
  const { events } = await new AuditEventModel(tenantId).page({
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
    const model = new AuditEventModel(tenantId);
    await model.append(
      eventAt(tenantId, "expired", new Date(now.getTime() - 31 * DAY_MS)),
    );
    await model.append(
      eventAt(tenantId, "kept", new Date(now.getTime() - 29 * DAY_MS)),
    );

    await ApplyEventRetention();

    expect(await recordIds(tenantId)).to.deep.equal(["kept"]);
  });
});

describe("[unit] audit events — tenant lifecycle", () => {
  it("drops every event of a deleted tenant and none of another's", async () => {
    const deleted = "audit-deleted-tenant";
    const other = "audit-other-tenant";
    await new AuditEventModel(deleted).append(
      eventAt(deleted, "gone", new Date()),
    );
    await new AuditEventModel(other).append(
      eventAt(other, "stays", new Date()),
    );

    await ExecuteHooks(Hook.TENANT_DELETED, deleted);

    expect(await recordIds(deleted)).to.deep.equal([]);
    expect(await recordIds(other)).to.deep.equal(["stays"]);
  });

  it("drops the events a deleted tenant has in a stream another module declares, and none of another tenant's", async () => {
    const deleted = "audit-deleted-stream-tenant";
    const other = "audit-other-stream-tenant";
    const views = (tenantId: string) =>
      GetEventStream(ObservedNoteView, tenantId);
    for (const tenantId of [deleted, other]) {
      await views(tenantId).append([{ at: new Date(), noteId: "seen" }]);
      expect(await views(tenantId).count({}), tenantId).to.equal(1);
    }

    await ExecuteHooks(Hook.TENANT_DELETED, deleted);

    expect(
      await views(deleted).count({}),
      "a deletion that purges the DMS's own stream only",
    ).to.equal(0);
    expect(await views(other).count({})).to.equal(1);
  });

  it("drops the events a deleted tenant stored before the trail moved to the event store", async () => {
    const tenantId = "audit-older-tenant";
    const schema = Schema.get(TENANT_SCHEMA_NAME);
    if (!schema) throw new Error("no tenant schema");
    await schema.createInstance(tenantId).run();
    const {
      actor,
      tenantId: _,
      ...stored
    } = eventAt(tenantId, "older", new Date());
    await schema
      .instance(tenantId)
      .table(auditEventsTableName)
      .insert({ ...stored, actorId: actor.id, actor })
      .run();
    expect(await recordIds(tenantId)).to.deep.equal(["older"]);

    await ExecuteHooks(Hook.TENANT_DELETED, tenantId);

    expect(await recordIds(tenantId)).to.deep.equal([]);
  });

  it("writes the tenant's events to its data export", async () => {
    const tenantId = "audit-export-tenant";
    const model = new AuditEventModel(tenantId);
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

describe("[unit] audit events — erased member", () => {
  const WORKSPACES = ["audit-erasure-one", "audit-erasure-two"];
  const LEAVER = "audit-leaver";
  const STAYER = "audit-stayer";
  const SOURCES: Pick<AuditEvent, "actor" | "origin">[] = [
    {
      actor: { kind: "user", id: LEAVER, name: "Leaver" },
      origin: { surface: "dashboard", ip: "192.0.2.1", userAgent: "browser" },
    },
    {
      actor: { kind: "agent", id: LEAVER, name: "Leaver" },
      origin: { surface: "mcp", client: "assistant", tokenId: "token-1" },
    },
    {
      actor: { kind: "user", id: LEAVER, name: "Leaver" },
      origin: { surface: "automation", runId: "run-1" },
    },
    {
      actor: { kind: "user", id: STAYER, name: "Stayer" },
      origin: { surface: "dashboard", ip: "192.0.2.2", userAgent: "browser" },
    },
  ];

  it("removes what names the member from their events of every workspace, and keeps how and where each was made", async () => {
    const at = new Date("2026-01-02T03:04:05.000Z");
    await GetModel(TenantModel)
      .table.insert(WORKSPACES.map((_id) => ({ _id, name: _id })))
      .run();
    for (const tenantId of WORKSPACES) {
      await RecordAuditEvents(
        SOURCES.map((source, index) => ({
          ...eventAt(tenantId, `record-${index}`, at),
          before: { name: "Old" },
          after: { name: "New" },
          ...source,
        })),
      );
    }

    await eraseFromAuditTrails({ userId: LEAVER, email: "", tenantIds: [] });

    const erased = { id: ERASED_AUDIT_ACTOR_ID, name: "" };
    for (const tenantId of WORKSPACES) {
      const { events } = await new AuditEventModel(tenantId).page({
        tenantId,
        table: TABLE,
        limit: 10,
      });
      events.sort((a, b) => a.recordId.localeCompare(b.recordId));
      expect(
        events.map(({ actor, origin }) => ({ actor, origin })),
        `an erasure that writes one kind or surface on every event of ${tenantId}`,
      ).to.deep.equal([
        {
          actor: { kind: "user", ...erased },
          origin: { surface: "dashboard" },
        },
        { actor: { kind: "agent", ...erased }, origin: { surface: "mcp" } },
        {
          actor: { kind: "user", ...erased },
          origin: { surface: "automation" },
        },
        SOURCES[3],
      ]);
      for (const { before, after, changedFields, at: kept } of events) {
        expect({ before, after, changedFields, at: kept }).to.deep.equal({
          before: { name: "Old" },
          after: { name: "New" },
          changedFields: ["name"],
          at,
        });
      }
    }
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

describe("[unit] audit events — batches and counts", () => {
  it("stores a batch spanning two tenants in each tenant's own trail", async () => {
    const first = "audit-batch-first";
    const second = "audit-batch-second";

    await RecordAuditEvents([
      eventAt(first, "one", new Date()),
      eventAt(second, "two", new Date()),
      eventAt(first, "three", new Date()),
    ]);

    expect(await recordIds(first)).to.deep.equal(["one", "three"]);
    expect(await recordIds(second)).to.deep.equal(["two"]);
  });

  it("counts up to the limit and says when more events match", async () => {
    const tenantId = "audit-count-tenant";
    const model = new AuditEventModel(tenantId);
    const at = new Date();
    await model.appendAll(
      Array.from({ length: AUDIT_EVENT_COUNT_LIMIT + 1 }, (_, index) =>
        eventAt(tenantId, `r${index}`, at),
      ),
    );

    const page = await model.page({ tenantId, limit: 1 });

    expect(page.total).to.equal(AUDIT_EVENT_COUNT_LIMIT);
    expect(page.totalCapped).to.equal(true);
    expect(page.events).to.have.length(1);
  });

  it("reads a full second page and no overlap with the first", async () => {
    const tenantId = "audit-page-two-tenant";
    const model = new AuditEventModel(tenantId);
    const start = Date.now();
    await model.appendAll(
      Array.from({ length: 5 }, (_, index) =>
        eventAt(tenantId, `r${index}`, new Date(start - index * 1000)),
      ),
    );

    const first = await model.page({ tenantId, limit: 2 });
    const second = await model.page({ tenantId, limit: 2, offset: 2 });

    expect(first.events.map((event) => event.recordId)).to.deep.equal([
      "r0",
      "r1",
    ]);
    expect(second.events.map((event) => event.recordId)).to.deep.equal([
      "r2",
      "r3",
    ]);
  });

  it("exports every event once when more than an entry share one instant", async () => {
    const tenantId = "audit-export-ties-tenant";
    const at = new Date();
    await new AuditEventModel(tenantId).appendAll(
      Array.from({ length: EVENTS_PER_EXPORT_ENTRY + 1 }, (_, index) =>
        eventAt(tenantId, `tie-${index}`, at),
      ),
    );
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

    const ids = [...entries.values()].flatMap((entry) =>
      Array.isArray(entry) ? entry.map((event) => JSON.stringify(event)) : [],
    );
    expect([...entries.keys()]).to.deep.equal([
      "audit-events/1.json",
      "audit-events/2.json",
    ]);
    expect(new Set(ids).size).to.equal(EVENTS_PER_EXPORT_ENTRY + 1);
  });
});

describe("[unit] audit events — filters", () => {
  const tenantId = DEFAULT_TENANT_ID;
  const table = "audit-events-filters";

  function written(
    recordId: string,
    action: AuditEvent["action"],
    actor: AuditEvent["actor"],
  ): AuditEvent {
    return {
      tenantId,
      table,
      recordId,
      action,
      changedFields: [],
      actor,
      origin: { surface: actor.kind === "agent" ? "mcp" : "dashboard" },
    };
  }

  before(async () => {
    const ada: AuditEvent["actor"] = {
      kind: "user",
      id: "filters-ada",
      name: "Ada Lovelace",
    };
    const grace: AuditEvent["actor"] = {
      kind: "user",
      id: "filters-grace",
      name: "Grace",
    };
    await RecordAuditEvents([
      written("by-ada", "update", ada),
      written("archived-by-ada", "archive", ada),
      written("by-adas-agent", "update", { ...ada, kind: "agent" }),
      written("by-grace", "delete", grace),
    ]);
  });

  async function matching(
    filters: Partial<Parameters<AuditEventModel["page"]>[0]>,
  ): Promise<string[]> {
    const { events } = await new AuditEventModel(tenantId).page({
      tenantId,
      table,
      limit: 10,
      ...filters,
    });
    return events.map((event) => event.recordId).sort();
  }

  it("finds a member's events by part of their name, whatever its case", async () => {
    expect(
      await matching({ actorName: { mode: "contains", value: "lovel" } }),
    ).to.deep.equal(["archived-by-ada", "by-ada", "by-adas-agent"]);
  });

  it("tells a member's own writes from their agent's", async () => {
    expect(
      await matching({ actorKind: { mode: "is", value: "agent" } }),
    ).to.deep.equal(["by-adas-agent"]);
    expect(
      await matching({ actorKind: { mode: "is_not", value: "agent" } }),
    ).to.deep.equal(["archived-by-ada", "by-ada", "by-grace"]);
  });

  it("keeps the events of one action, or every other", async () => {
    expect(
      await matching({ action: { mode: "is", value: "archive" } }),
    ).to.deep.equal(["archived-by-ada"]);
    expect(
      await matching({ action: { mode: "is_not", value: "update" } }),
    ).to.deep.equal(["archived-by-ada", "by-grace"]);
  });

  it("gives back the record's label and how to write each value", async () => {
    await RecordAuditEvents([
      {
        ...written("labelled", "update", {
          kind: "user",
          id: "filters-ada",
          name: "Ada",
        }),
        changedFields: ["name", "due"],
        after: { name: { en: "Task" }, due: "2026-12-08T00:00:00.000Z" },
        valueKinds: { name: "localized", due: "date" },
        recordLabel: { en: "Task" },
      },
    ]);
    const { events } = await new AuditEventModel(tenantId).page({
      tenantId,
      table,
      recordId: "labelled",
      limit: 1,
    });
    expect(events[0]?.recordLabel).to.deep.equal({ en: "Task" });
    expect(events[0]?.valueKinds).to.deep.equal({
      name: "localized",
      due: "date",
    });
  });
});

describe("[unit] audit events — indexes", () => {
  let client: MongoClient;

  before(async () => {
    const url = process.env.TEST_MONGO_URL;
    if (!url) throw new Error("TEST_MONGO_URL is not set");
    client = await MongoClient.connect(url);
  });

  after(async () => {
    await client.close();
  });

  async function plansOf(read: () => Promise<void>): Promise<string[]> {
    const { databases } = await client.db().admin().listDatabases();
    const names = databases.map(({ name }) => name);
    const setLevel = (level: number) =>
      Promise.all(
        names.map((name) => client.db(name).command({ profile: level })),
      );
    const since = new Date();
    await setLevel(PROFILE_ALL);
    try {
      await read();
    } finally {
      await setLevel(PROFILE_OFF);
    }
    const plans = await Promise.all(
      names.map((name) =>
        client
          .db(name)
          .collection("system.profile")
          .find({
            ns: { $regex: `${AUDIT_COLLECTION_SUFFIX}$` },
            ts: { $gte: since },
          })
          .toArray(),
      ),
    );
    return plans.flat().map((entry) => String(entry.planSummary ?? ""));
  }

  it("reads one record's history and one member's activity through their own indexes", async () => {
    const tenantId = "audit-index-tenant";
    const model = new AuditEventModel(tenantId);
    const now = Date.now();
    await model.appendAll(
      Array.from({ length: OTHER_EVENTS }, (_, index) => ({
        ...eventAt(tenantId, `other-${index}`, new Date(now - index * 1000)),
        actor: { kind: "user" as const, id: `other-${index}`, name: "Other" },
      })),
    );
    await model.append(eventAt(tenantId, "indexed", new Date(now - DAY_MS)));

    const recordPlans = await plansOf(async () => {
      await model.page({
        tenantId,
        table: TABLE,
        recordId: "indexed",
        limit: 5,
      });
    });
    const actorPlans = await plansOf(async () => {
      await model.page({ tenantId, actorId: "audit-unit-user", limit: 5 });
    });

    expect(recordPlans, "record plans").to.have.length.above(0);
    for (const plan of recordPlans) {
      expect(plan).to.include("table: 1, recordId: 1");
    }
    expect(actorPlans, "actor plans").to.have.length.above(0);
    for (const plan of actorPlans) {
      expect(plan).to.include("actorId: 1, at: 1");
    }
  });
});
