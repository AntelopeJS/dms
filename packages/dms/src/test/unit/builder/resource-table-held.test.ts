import { Schema } from "@antelopejs/interface-database";
import {
  CORE_SCHEMA_NAME,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import {
  CreateResource,
  DeleteResource,
  ListResources,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { refusalOf } from "./helpers/refusal";

const OP_TIMEOUT = 60_000;
const DATABASE_FILE = "account/database.ts";
const ROW = "held-table-row";

let app: Fixture;

function create(name: string, schema?: string) {
  return CreateResource({
    name,
    schema,
    fields: [{ name: "title", dataType: { $dataType: "string" } }],
  });
}

function rowsOf(table: string) {
  const schema = Schema.get(CORE_SCHEMA_NAME);
  if (!schema) {
    throw new Error("No core schema");
  }
  return schema.instance().table(table);
}

describe("a resource whose table something else already uses: it would take the DMS's accounts for its own, and deleting it would empty them", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createFixture();
  });

  afterEach(destroyFixture);

  for (const { name, schema, table } of [
    { name: "user", schema: undefined, table: "users" },
    { name: "session", schema: CORE_SCHEMA_NAME, table: "sessions" },
    { name: "role", schema: TENANT_SCHEMA_NAME, table: "roles" },
  ]) {
    it(`refuses "${name}", whose table the DMS registers, and writes nothing`, async () => {
      expect(refusalOf(await create(name, schema))).to.include(
        `"${table}" of the "${schema ?? CORE_SCHEMA_NAME}" schema, which the DMS already uses`,
      );
      expect(await ListResources()).to.deep.equal([]);
    });
  }

  it("creates it in a schema where the table is free", async () => {
    expectOk(await create("role"), "CreateResource");
  });

  it("refuses a second resource whose name gives the table of the first", async () => {
    expectOk(await create("box"), "CreateResource");
    expect(refusalOf(await create("boxe"))).to.include('the resource "box"');
  });

  it("deletes a resource over a table of the DMS, and leaves the rows with a warning", async () => {
    expectOk(await create("account"), "CreateResource");
    const source = app.read(DATABASE_FILE);
    expect(source).to.include('"accounts"');
    app.write(DATABASE_FILE, source.replaceAll('"accounts"', '"users"'));
    await rowsOf("users")
      .insert([{ _id: ROW }])
      .run();
    try {
      const deleted = await DeleteResource("account");
      expectOk(deleted, "DeleteResource");
      expect(await rowsOf("users").get(ROW).run()).to.include({ _id: ROW });
      expect(
        (deleted.ok ? (deleted.warnings ?? []) : []).map(({ code }) => code),
      ).to.deep.equal(["data_not_dropped"]);
    } finally {
      await rowsOf("users").get(ROW).delete().run();
    }
  });
});
