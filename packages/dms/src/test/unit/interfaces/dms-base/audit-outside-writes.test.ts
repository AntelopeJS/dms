import { Controller } from "@antelopejs/interface-api";
import { DataController } from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
} from "@antelopejs/interface-data-api/metadata";
import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import type { AuditEvent } from "@antelopejs/interface-dms/audit-trail";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import {
  observedValueTableOf,
  onOptedInTable,
  withObservedValues,
} from "@antelopejs/interface-dms/base/table-view/internal/audit-outside-writes";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";

const TABLE = "outside-writes-unit";
const NOT_OPTED_IN_TABLE = "outside-writes-unit-closed";
const COMBINED_TABLE = "outside-writes-unit-combined";
const LATER_TABLE = "outside-writes-unit-later";
const UNHEARD_TABLE = "outside-writes-unit-unheard";
const ALL_TABLE = "outside-writes-unit-all";
const DROPPED_TABLE = "outside-writes-unit-dropped";

@RegisterTable(TABLE, CORE_SCHEMA_NAME)
class Entry extends Table {
  @Field("string") declare name: string;
  @Field("string") declare city: string;
  @Field("string") declare token: string;
  @Field("string") declare vaultKey: string;
  @Field("string", { hiddenFromAi: true }) declare code: string;
}

@RegisterTable(COMBINED_TABLE, CORE_SCHEMA_NAME)
class CombinedEntry extends Table {
  @Field("string") declare name: string;
  @Field("string") declare city: string;
  @Field("string") declare token: string;
}

@RegisterTable(NOT_OPTED_IN_TABLE, CORE_SCHEMA_NAME)
class ClosedEntry extends Table {
  @Field("string") declare name: string;
}

@RegisterTable(ALL_TABLE, CORE_SCHEMA_NAME)
class AllEntry extends Table {
  @Field("string") declare name: string;
  @Field("string") declare resetToken: string;
}

@RegisterTable(DROPPED_TABLE, CORE_SCHEMA_NAME)
class DroppedEntry extends Table {
  @Field("string") declare name: string;
}

@RegisterTable(LATER_TABLE, CORE_SCHEMA_NAME)
class LaterEntry extends Table {
  @Field("string") declare name: string;
}

@RegisterTable(UNHEARD_TABLE, CORE_SCHEMA_NAME)
class UnheardEntry extends Table {
  @Field("string") declare name: string;
}

class EntryAPI extends DataController(
  Entry,
  TableViewRoutes.All,
  Controller("/api/outside-writes-unit"),
) {
  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;

  @Column({ name: "City", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare city: string;

  @Column({ name: "Token", type: new DefaultDataTypes.StringType(), ai: false })
  @Access(AccessMode.ReadWrite)
  declare token: string;

  @Column({ name: "Vault key", type: new DefaultDataTypes.SecretType() })
  @Access(AccessMode.ReadWrite)
  declare vaultKey: string;

  @Column({ name: "Code", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare code: string;
}

class CombinedFirstAPI extends DataController(
  CombinedEntry,
  TableViewRoutes.All,
  Controller("/api/outside-writes-unit-combined-first"),
) {
  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;

  @Column({ name: "Token", type: new DefaultDataTypes.StringType(), ai: false })
  @Access(AccessMode.ReadWrite)
  declare token: string;
}

class CombinedSecondAPI extends DataController(
  CombinedEntry,
  TableViewRoutes.All,
  Controller("/api/outside-writes-unit-combined-second"),
) {
  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Column({ name: "City", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare city: string;

  @Column({ name: "Token", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare token: string;
}

class ClosedAPI extends DataController(
  ClosedEntry,
  TableViewRoutes.All,
  Controller("/api/outside-writes-unit-closed"),
) {
  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;
}

class AllAPI extends DataController(
  AllEntry,
  TableViewRoutes.All,
  Controller("/api/outside-writes-unit-all"),
) {
  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;
}

class DroppedAPI extends DataController(
  DroppedEntry,
  TableViewRoutes.All,
  Controller("/api/outside-writes-unit-dropped"),
) {
  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;
}

class LaterAPI extends DataController(
  LaterEntry,
  TableViewRoutes.All,
  Controller("/api/outside-writes-unit-later"),
) {
  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;
}

class UnheardAPI extends DataController(
  UnheardEntry,
  TableViewRoutes.All,
  Controller("/api/outside-writes-unit-unheard"),
) {
  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;
}

TableView(EntryAPI, {
  realtime: false,
  labelKey: "name",
  audit: {
    fields: ["name", "token", "vaultKey", "code"],
    outsideWrites: true,
  },
});
TableView(ClosedAPI, { realtime: false, audit: { fields: ["name"] } });
TableView(AllAPI, {
  realtime: false,
  audit: { fields: "all", outsideWrites: true },
});
TableView(DroppedAPI, {
  realtime: false,
  audit: { fields: ["name"], outsideWrites: true },
});
TableView(DroppedAPI, {
  realtime: false,
  rowActions: { add: true, edit: true },
  audit: { fields: ["name"] },
});
TableView(CombinedFirstAPI, {
  realtime: false,
  audit: { fields: ["name", "token"], outsideWrites: true },
});
TableView(CombinedSecondAPI, {
  realtime: false,
  audit: { fields: ["city", "token"], outsideWrites: true },
});

const ACTOR = { kind: "user", id: "u1", name: "Ada" } as const;

function eventOf(
  action: AuditEvent["action"],
  changedFields: string[],
): AuditEvent {
  return {
    tenantId: "default",
    table: TABLE,
    recordId: "e1",
    action,
    changedFields,
    actor: ACTOR,
    origin: { surface: "dashboard" },
  };
}

function tableOf() {
  const table = observedValueTableOf(CORE_SCHEMA_NAME, TABLE);
  if (!table) throw new Error("the table view registered no observed table");
  return table;
}

describe("[unit] interfaces/dms-base — the values of writes made outside a table view", () => {
  it("describes no table for a table view that lists audit.fields without outsideWrites (fails if every table view registers)", () => {
    expect(observedValueTableOf(CORE_SCHEMA_NAME, NOT_OPTED_IN_TABLE)).to.equal(
      undefined,
    );
  });

  it("describes no table for a table nothing opted in", () => {
    expect(observedValueTableOf(CORE_SCHEMA_NAME, "no-such-table")).to.equal(
      undefined,
    );
    expect(observedValueTableOf("another-schema", TABLE)).to.equal(undefined);
  });

  it("records the fields the table view lists, never a secret, a hidden-from-AI field or an ai: false column (fails if a hidden field is not a secret)", () => {
    const table = tableOf();

    expect(table.recordsValues).to.equal(true);
    expect(table.valueFields("name")).to.equal(true);
    expect(
      table.valueFields("city"),
      "a field audit.fields does not list",
    ).to.equal(false);
    for (const field of ["token", "vaultKey", "code"]) {
      expect(
        table.valueFields(field),
        `${field} recorded though hidden`,
      ).to.equal(false);
      expect(table.fieldKinds.secrets.has(field)).to.equal(true);
    }
    expect(table.labelField).to.equal("name");
  });

  it("combines the table views that opt in: a field one lists is recorded unless another treats it as a secret (fails if the kinds are not united)", () => {
    const table = observedValueTableOf(CORE_SCHEMA_NAME, COMBINED_TABLE);

    expect(table?.valueFields("name")).to.equal(true);
    expect(
      table?.valueFields("city"),
      "a field only the second table view lists",
    ).to.equal(true);
    expect(
      table?.valueFields("token"),
      "an ai: false column recorded because another table view lists it",
    ).to.equal(false);
  });

  it('records under "all" only the fields the table view has a column for, as an outside write can set any stored field (fails if a field with no column is recorded)', () => {
    const table = observedValueTableOf(CORE_SCHEMA_NAME, ALL_TABLE);

    expect(table?.valueFields("name")).to.equal(true);
    expect(table?.valueFields("resetToken")).to.equal(false);
  });

  it("describes no table once the writing table view's options stop opting in (fails if a read-only view's opt-in outlives the writer's options)", () => {
    expect(observedValueTableOf(CORE_SCHEMA_NAME, DROPPED_TABLE)).to.equal(
      undefined,
    );
  });
});

describe("[unit] interfaces/dms-base — the values an outside write records", () => {
  it("names the fields a model's _internal record changed, not _internal (fails if a modified field is named as _internal)", () => {
    const event = withObservedValues(
      eventOf("update", ["city", "_internal"]),
      tableOf(),
      {
        before: {
          _id: "e1",
          city: "Paris",
          _internal: { data: { name: "Ada" } },
        },
        after: {
          _id: "e1",
          city: "London",
          _internal: { data: { name: "Ada L." } },
        },
      },
    );

    expect(event.changedFields).to.have.members(["city", "name"]);
    expect(event.before).to.deep.equal({ name: "Ada" });
    expect(event.after).to.deep.equal({ name: "Ada L." });
  });

  it("names the fields of a create and records the values of the listed ones from its row", () => {
    const event = withObservedValues(
      eventOf("create", ["name", "city", "token"]),
      tableOf(),
      { after: { _id: "e1", name: "Ada", city: "London", token: "t-1" } },
    );

    expect(event.changedFields).to.deep.equal(["name", "city", "token"]);
    expect(
      event.after,
      "a field audit.fields does not list, or a secret",
    ).to.deep.equal({ name: "Ada" });
    expect(event.before).to.equal(undefined);
    expect(event.valueKinds).to.deep.equal({ token: "secret" });
    expect(event.recordLabel).to.equal("Ada");
  });

  it("records an update's values from the rows it knows, before and after (fails if before is dropped)", () => {
    const event = withObservedValues(eventOf("update", ["name"]), tableOf(), {
      before: { _id: "e1", name: "Ada" },
      after: { _id: "e1", name: "Ada L." },
    });

    expect(event.before).to.deep.equal({ name: "Ada" });
    expect(event.after).to.deep.equal({ name: "Ada L." });
  });

  it("names the changed fields of an update that names none, from the two rows (fails if the names stay empty)", () => {
    const event = withObservedValues(eventOf("update", []), tableOf(), {
      before: { _id: "e1", name: "Ada", city: "Paris", code: "c-1" },
      after: { _id: "e1", name: "Ada", city: "London", code: "c-2" },
    });

    expect(event.changedFields).to.have.members(["city", "code"]);
    expect(event.before).to.deep.equal(undefined);
    expect(event.valueKinds).to.deep.equal({ code: "secret" });
  });

  it("records a delete's non-null opted-in values from its row before (fails if a secret or a null is recorded)", () => {
    const event = withObservedValues(eventOf("delete", []), tableOf(), {
      before: {
        _id: "e1",
        name: "Ada",
        city: null,
        token: "t-1",
        code: "c-1",
      },
    });

    expect(event.before).to.deep.equal({ name: "Ada" });
    expect(event.after).to.equal(undefined);
    expect(event.changedFields).to.deep.equal([]);
  });

  it("leaves the event as it is when no row is known (fails if it invents values)", () => {
    const named = eventOf("update", ["name", "token"]);

    expect(withObservedValues(named, tableOf(), {})).to.equal(named);
  });
});

describe("[unit] interfaces/dms-base — the tables whose rows the database reads before a write", () => {
  const keyOf = (table: string) => `${CORE_SCHEMA_NAME}/${table}`;

  it("hands a listener each opted-in table once, those opted in so far and those that opt in later, until it stops listening (fails if the earlier tables are not replayed)", () => {
    const heard: string[] = [];
    const stop = onOptedInTable((schema, table) => {
      heard.push(`${schema}/${table}`);
    });

    expect(heard, "a table opted in before the listener").to.include(
      keyOf(TABLE),
    );
    expect(
      heard.filter((key) => key === keyOf(COMBINED_TABLE)),
      "a table heard once per table view that opts it in",
    ).to.have.length(1);
    expect(heard).to.not.include(keyOf(NOT_OPTED_IN_TABLE));

    TableView(LaterAPI, {
      realtime: false,
      audit: { fields: ["name"], outsideWrites: true },
    });
    expect(heard, "a table opted in after the listener").to.include(
      keyOf(LATER_TABLE),
    );

    stop();
    TableView(UnheardAPI, {
      realtime: false,
      audit: { fields: ["name"], outsideWrites: true },
    });
    expect(heard, "a listener that keeps hearing once stopped").to.not.include(
      keyOf(UNHEARD_TABLE),
    );
  });
});
