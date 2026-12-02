// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CUSTOMERS } from "./helpers/mockup-entities";
import {
  all,
  answerDatabase,
  click,
  CONNECTED,
  DATABASE_SEGMENT,
  databaseReads,
  drawnEdges,
  drawnTables,
  ENTITIES,
  find,
  listedTables,
  mount,
  openData,
  openExplorer,
  PAGES,
  PAGES_SEGMENT,
  rowCount,
  text,
  unmount,
  viewer,
} from "./helpers/mockup-database";
import { flush, mockupState } from "./helpers/mockup-runtime";

afterEach(unmount);

describe("the DB explorer's source", () => {
  it("offers no toggle with entities alone, reads them, and asks the backend for nothing (fails when a toggle shows for one source, or the explorer reads a database the spec does not name)", async () => {
    await openExplorer({ entities: ENTITIES });

    expect(find("[data-dms-mockup-database-source]")).toBeNull();
    expect(drawnTables()).toEqual(["customers", "orders"]);
    expect(databaseReads()).toBe(0);
  });

  it("reads the connected database from the backend when the explorer opens on it, and draws its tables, with no Entities JSON toggle (fails when the read is of another URL, happens before the explorer opens, or the tables are the entities')", async () => {
    await mount({ connection: "crm" });
    expect(databaseReads()).toBe(0);

    await click(DATABASE_SEGMENT);

    expect(databaseReads()).toBe(1);
    expect(drawnTables()).toEqual(["public.customers", "public.orders"]);
    expect(drawnEdges()).toEqual([
      ["Edge from public.orders to public.customers", "customer_id"],
    ]);
    expect(find("[data-dms-mockup-database-source]")).toBeNull();
    expect(find("[data-dms-mockup-database-json-toggle]")).toBeNull();
  });

  it("shows no rows for a connected database: its columns head an empty grid that says why (fails when the grid invents rows, or draws no columns)", async () => {
    await openData({ connection: "crm" });

    expect(listedTables()).toEqual(["public.customers", "public.orders"]);
    expect(text("[data-dms-mockup-database-table-name]")).toBe(
      "public.customers",
    );
    expect(
      all("[data-dms-mockup-database-column]").map(
        (column) => column.dataset.dmsMockupDatabaseColumn,
      ),
    ).toEqual(["id", "name"]);
    expect(rowCount()).toBe(0);
    expect(text("[data-dms-mockup-database-empty]")).toBe(
      "dms.mockup.database_rows_hidden",
    );
    expect(find("[data-dms-mockup-database-bar]")).toBeNull();
  });
});

describe("the DB explorer's read of a connected database", () => {
  it("says it is reading while the backend has not answered, then draws the tables (fails when the explorer shows an empty schema or nothing while it waits)", async () => {
    let answer = () => {};
    await mount({ connection: "crm" });
    answerDatabase(
      () =>
        new Promise<object>((resolve) => {
          answer = () => resolve({ tables: CONNECTED });
        }),
    );

    await click(DATABASE_SEGMENT);

    expect(find("[data-dms-mockup-database-loading]")).not.toBeNull();
    expect(find("[data-dms-mockup-database-empty-schema]")).toBeNull();
    expect(drawnTables()).toEqual([]);

    answer();
    await flush();

    expect(find("[data-dms-mockup-database-loading]")).toBeNull();
    expect(drawnTables()).toEqual(["public.customers", "public.orders"]);
  });

  it("ignores the answer of a read that a newer one replaced, so a slow first answer never overwrites the tables of the second (fails when the last answer to arrive wins)", async () => {
    let answerFirst = () => {};
    await mount({ connection: "crm" });
    answerDatabase(
      () =>
        new Promise<object>((resolve) => {
          answerFirst = () =>
            resolve({
              tables: [{ name: "stale", badges: [], columns: [] }],
            });
        }),
    );
    await click(DATABASE_SEGMENT);
    await click(PAGES_SEGMENT);
    answerDatabase(async () => ({ tables: CONNECTED }));
    await click(DATABASE_SEGMENT);

    answerFirst();
    await flush();

    expect(drawnTables()).toEqual(["public.customers", "public.orders"]);
  });

  it("says the read failed and reads again on Retry (fails when the failure is an empty schema, no retry is offered, or Retry reads nothing)", async () => {
    await mount({ connection: "crm" });
    answerDatabase(() => Promise.reject(new Error("down")));

    await click(DATABASE_SEGMENT);

    expect(find("[data-dms-mockup-database-failed]")).not.toBeNull();
    expect(find("[data-dms-mockup-database-empty-schema]")).toBeNull();
    expect(databaseReads()).toBe(1);

    answerDatabase(async () => ({ tables: CONNECTED }));
    await click("[data-dms-mockup-database-retry]");

    expect(find("[data-dms-mockup-database-failed]")).toBeNull();
    expect(drawnTables()).toEqual(["public.customers", "public.orders"]);
  });

  it("leaves a failed read behind when the toggle goes to the spec's entities, and draws them (fails when the failure stays over the entities, or they never draw)", async () => {
    await mount({ entities: ENTITIES, connection: "crm" });
    answerDatabase(() => Promise.reject(new Error("down")));
    await click(DATABASE_SEGMENT);
    expect(find("[data-dms-mockup-database-failed]")).not.toBeNull();

    await click("[data-dms-mockup-database-source=spec]");

    expect(find("[data-dms-mockup-database-failed]")).toBeNull();
    expect(drawnTables()).toEqual(["customers", "orders"]);
  });

  it("keeps the tables it read when the explorer closes and opens again on the same connection (fails when every opening reads the whole database again)", async () => {
    await mount({ connection: "crm" });
    await click(DATABASE_SEGMENT);
    await click(PAGES_SEGMENT);

    await click(DATABASE_SEGMENT);

    expect(databaseReads()).toBe(1);
    expect(drawnTables()).toEqual(["public.customers", "public.orders"]);
  });

  it("takes an answer that is not a list of tables for a failure, whatever its tables hold (fails when a column of an unknown role or a table with no columns is drawn)", async () => {
    await mount({ connection: "crm" });
    answerDatabase(async () => ({
      tables: [
        {
          name: "public.broken",
          badges: [],
          columns: [{ name: "id", type: "uuid", role: "primary" }],
        },
      ],
    }));

    await click(DATABASE_SEGMENT);

    expect(find("[data-dms-mockup-database-failed]")).not.toBeNull();
    expect(drawnTables()).toEqual([]);
  });
});

describe("the DB explorer's choice of source", () => {
  it("starts on the introspected DB when the spec has a connection, and the toggle goes to the spec's entities and back without reading the database again (fails when it starts on the entities, the toggle does not switch the source, or coming back reads the same connection twice)", async () => {
    await openExplorer({ entities: ENTITIES, connection: "crm" });

    expect(
      all("[data-dms-mockup-database-source]").map(
        (source) => source.dataset.dmsMockupDatabaseSource,
      ),
    ).toEqual(["spec", "connection"]);
    expect(drawnTables()).toEqual(["public.customers", "public.orders"]);

    await click("[data-dms-mockup-database-source=spec]");
    expect(drawnTables()).toEqual(["customers", "orders"]);

    await click("[data-dms-mockup-database-source=connection]");
    expect(drawnTables()).toEqual(["public.customers", "public.orders"]);
    expect(databaseReads()).toBe(1);
  });

  it("forgets the open table when the source changes, and shows no rows bar over an introspected table (fails when a table of one source stays open on the other)", async () => {
    await openData({ entities: ENTITIES, connection: "crm" });
    expect(text("[data-dms-mockup-database-table-name]")).toBe(
      "public.customers",
    );
    expect(find("[data-dms-mockup-database-bar]")).toBeNull();

    await click("[data-dms-mockup-database-source=spec]");

    expect(text("[data-dms-mockup-database-table-name]")).toBe("customers");
    expect(find("[data-dms-mockup-database-bar]")).not.toBeNull();
  });

  it("forgets the open table when the state on screen no longer has its entity (fails when the explorer keeps a table its schema lacks)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click('.vue-flow__node[data-id="orders"]');
    expect(find("[data-open]")?.dataset.dmsMockupDatabaseNode).toBe("orders");

    await viewer().publish(
      "state",
      mockupState({ pages: PAGES, entities: [CUSTOMERS] }),
    );

    expect(drawnTables()).toEqual(["customers"]);
    expect(find("[data-open]")).toBeNull();
  });
});
