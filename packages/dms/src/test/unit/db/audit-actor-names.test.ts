import { mock } from "node:test";
import type { AuditEvent } from "@antelopejs/interface-dms/audit-trail";
import { expect } from "chai";
import { AuditEventModel, auditEventsTableName } from "../../../db";
import { databaseReads } from "../../helpers/database-reads";

const DAY_MS = 24 * 60 * 60 * 1000;
const GRACE = { id: "names-grace", name: "Grace" };

function eventBy(
  tenantId: string,
  recordId: string,
  { id, name }: { id: string; name: string },
  at = new Date(),
): AuditEvent {
  return {
    tenantId,
    table: "audit-actor-names",
    recordId,
    action: "update",
    changedFields: [],
    actor: { kind: "user", id, name },
    origin: { surface: "dashboard" },
    at,
  };
}

describe("[unit] audit events — filter on the actor's name", () => {
  it("finds an event by the name it holds, not by another name of its member (fails when the filter answers every event of the members it finds)", async () => {
    const tenantId = "audit-renamed-tenant";
    const model = new AuditEventModel(tenantId);
    const ada = "names-ada";
    await model.appendAll([
      eventBy(tenantId, "before", { id: ada, name: "Ada Byron" }),
      eventBy(tenantId, "after", { id: ada, name: "Ada Lovelace" }),
      ...Array.from({ length: 10 }, (_, index) =>
        eventBy(tenantId, `grace-${index}`, GRACE),
      ),
    ]);
    const named = async (
      mode: "is" | "is_not" | "contains" | "not_contains",
      value: string,
    ) => {
      const { events, total } = await model.page({
        tenantId,
        actorName: { mode, value },
        limit: 20,
      });
      expect(total, `${mode} ${value}`).to.equal(events.length);
      return events.map(({ recordId }) => recordId).sort();
    };

    expect(await named("contains", "BYRON")).to.deep.equal(["before"]);
    expect(await named("is", "Ada Lovelace")).to.deep.equal(["after"]);
    expect(await named("contains", "ada")).to.deep.equal(["after", "before"]);
    expect(await named("not_contains", "grace")).to.deep.equal([
      "after",
      "before",
    ]);
    expect(await named("is_not", "Ada Byron")).to.have.length(11);
    expect(await named("contains", "nobody")).to.deep.equal([]);
  });

  it("reads a few events of the trail to find those of a name (fails when the page or its count tests the name of every event)", async () => {
    const tenantId = "audit-name-reads-tenant";
    const model = new AuditEventModel(tenantId);
    const stored = 300;
    const past = Date.now() - 2 * DAY_MS;
    await model.appendAll([
      eventBy(
        tenantId,
        "by-zelda",
        { id: "names-zelda", name: "Zelda Rare" },
        new Date(past - DAY_MS),
      ),
      ...Array.from({ length: stored }, (_, index) =>
        eventBy(
          tenantId,
          `grace-${index}`,
          GRACE,
          new Date(past - index * 1000),
        ),
      ),
    ]);
    const totalNamed = async (value: string) => {
      const actorName = { mode: "contains", value } as const;
      return (await model.page({ tenantId, actorName, limit: 5 })).total;
    };
    mock.timers.enable({ apis: ["Date"], now: Date.now() + DAY_MS });
    try {
      await totalNamed("zelda");
    } finally {
      mock.timers.reset();
    }

    for (const [value, total] of [
      ["zelda", 1],
      ["nobody", 0],
    ] as const) {
      const reads = await databaseReads(async () => {
        expect(await totalNamed(value)).to.equal(total);
      });
      const examined = reads
        .filter(({ table }) => table === auditEventsTableName)
        .reduce((sum, read) => sum + read.examined, 0);
      expect(examined, value).to.be.within(1, stored / 10);
    }
  });
});
