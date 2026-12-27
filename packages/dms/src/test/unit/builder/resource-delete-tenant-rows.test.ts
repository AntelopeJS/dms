import { Schema } from "@antelopejs/interface-database";
import {
  CORE_SCHEMA_NAME,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import {
  CreateResource,
  DeleteResource,
} from "../../../implementations/dms-builder";
import { createFixture, destroyFixture } from "./harness";

const OP_TIMEOUT = 60_000;
const TENANT = "delete-tenant-rows-test";
const TABLE = "delete_warning_tickets";

/** The table's rows in one instance of a schema, or in its shared one with no `tenant`. */
function tickets(schemaName: string, tenant?: string) {
  const schema = Schema.get(schemaName);
  if (!schema) {
    throw new Error(`No schema ${schemaName}`);
  }
  return schema.instance(tenant).table(TABLE);
}

async function deleteTicketsOf(schema: string, keepData?: boolean) {
  const created = await CreateResource({
    name: "deleteWarningTicket",
    schema,
    fields: [{ name: "title", dataType: { $dataType: "string" } }],
  });
  expect(created.ok, JSON.stringify(created)).to.equal(true);
  const deleted = await DeleteResource("delete-warning-ticket", { keepData });
  if (!deleted.ok) {
    throw new Error(`DeleteResource failed: ${JSON.stringify(deleted.error)}`);
  }
  return deleted.warnings ?? [];
}

describe("deleting a resource whose rows belong to tenants: a deletion that says nothing leaves its caller believing the rows are gone", () => {
  beforeEach(function () {
    this.timeout(120_000);
    createFixture();
  });

  afterEach(async () => {
    await tickets(TENANT_SCHEMA_NAME, TENANT).delete().run();
    await tickets(CORE_SCHEMA_NAME).delete().run();
    destroyFixture();
  });

  it("warns that the rows of each tenant stay, and leaves them", async function () {
    this.timeout(OP_TIMEOUT);
    await tickets(TENANT_SCHEMA_NAME, TENANT)
      .insert([{ _id: "t1", title: "One" }])
      .run();

    const warnings = await deleteTicketsOf(TENANT_SCHEMA_NAME);

    expect(warnings.map((warning) => warning.code)).to.deep.equal([
      "data_not_dropped",
    ]);
    expect(warnings[0]?.message).to.contain("each tenant");
    expect(
      await tickets(TENANT_SCHEMA_NAME, TENANT).count().run(),
      "nothing of a tenant is deleted",
    ).to.equal(1);
  });

  it("warns of nothing when the caller asked to keep the rows", async function () {
    this.timeout(OP_TIMEOUT);
    expect(await deleteTicketsOf(TENANT_SCHEMA_NAME, true)).to.deep.equal([]);
  });

  it("warns of nothing for a resource with one shared table, whose rows it deletes", async function () {
    this.timeout(OP_TIMEOUT);
    await tickets(CORE_SCHEMA_NAME)
      .insert([{ _id: "c1", title: "One" }])
      .run();

    expect(await deleteTicketsOf(CORE_SCHEMA_NAME)).to.deep.equal([]);
    expect(await tickets(CORE_SCHEMA_NAME).count().run()).to.equal(0);
  });
});
