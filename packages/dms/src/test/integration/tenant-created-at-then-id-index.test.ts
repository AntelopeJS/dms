import { strict as assert } from "node:assert";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantModel } from "@antelopejs/interface-dms/db";
import { TENANT_CREATED_AT_THEN_ID_INDEX } from "@antelopejs/interface-dms/db/tables/tenants.table";

const TIED_AT = new Date("2001-01-01T00:00:00.000Z");
const EARLIER_AT = new Date("2000-01-01T00:00:00.000Z");
const PAGE_SIZE = 3;
const SEEDED: ReadonlyArray<{ _id: string; createdAt: Date }> = [
  { _id: "tenant-order-d", createdAt: TIED_AT },
  { _id: "tenant-order-b", createdAt: TIED_AT },
  { _id: "tenant-order-f", createdAt: TIED_AT },
  { _id: "tenant-order-a", createdAt: TIED_AT },
  { _id: "tenant-order-e", createdAt: TIED_AT },
  { _id: "tenant-order-c", createdAt: TIED_AT },
  { _id: "tenant-order-z", createdAt: EARLIER_AT },
];
const ASCENDING = [
  "tenant-order-z",
  "tenant-order-a",
  "tenant-order-b",
  "tenant-order-c",
  "tenant-order-d",
  "tenant-order-e",
  "tenant-order-f",
];
const SEEDED_IDS = new Set(ASCENDING);

describe("[integration] tenant createdAtThenId index", () => {
  const table = GetModel(TenantModel).table;

  before(async () => {
    for (const row of SEEDED) {
      await table.insert({ ...row, name: row._id }).run();
    }
  });

  after(async () => {
    for (const id of SEEDED_IDS) await table.get(id).delete().run();
  });

  async function ids(direction: "asc" | "desc"): Promise<string[]> {
    const rows = await table
      .orderBy(TENANT_CREATED_AT_THEN_ID_INDEX, direction)
      .run();
    return rows.map((row) => row._id).filter((id) => SEEDED_IDS.has(id));
  }

  it("orders ties on createdAt by _id ascending", async () => {
    assert.deepEqual(await ids("asc"), ASCENDING);
  });

  it("reverses both keys when descending", async () => {
    assert.deepEqual(await ids("desc"), [...ASCENDING].reverse());
  });

  it("pages through ties without skipping or repeating a row", async () => {
    const page = async (offset: number) =>
      table
        .orderBy(TENANT_CREATED_AT_THEN_ID_INDEX, "asc")
        .slice(offset, PAGE_SIZE)
        .run();
    const rows = [...(await page(0)), ...(await page(PAGE_SIZE))];
    assert.deepEqual(
      rows.map((row) => row._id),
      ASCENDING.slice(0, PAGE_SIZE * 2),
    );
  });
});
