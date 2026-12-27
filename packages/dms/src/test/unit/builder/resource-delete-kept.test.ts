import fs from "node:fs";
import path from "node:path";
import { Schema } from "@antelopejs/interface-database";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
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

const OP_TIMEOUT = 60_000;
/** What the class name `UnreadableTicket` gives when it is taken for a table name. */
const GUESSED_TABLE = "unreadableticket";

let app: Fixture;

async function create(name: string): Promise<void> {
  expectOk(
    await CreateResource({
      name,
      fields: [{ name: "title", dataType: { $dataType: "string" } }],
    }),
    `CreateResource ${name}`,
  );
}

/** Moves a resource's two files next to the root barrel, as a hand-written project may keep them. */
function flatten(name: string): void {
  app.write(`${name}.table.ts`, app.read(`${name}/database.ts`));
  app.write(
    `${name}.api.ts`,
    app
      .read(`${name}/data-api.ts`)
      .replace('"./database"', `"./${name}.table"`),
  );
  fs.rmSync(path.join(app.root, "src", name), { recursive: true });
}

function guessedTable() {
  const schema = Schema.get(CORE_SCHEMA_NAME);
  if (!schema) {
    throw new Error(`No schema ${CORE_SCHEMA_NAME}`);
  }
  return schema.instance().table(GUESSED_TABLE);
}

describe("deleting a resource takes only what is its own: an index file that exports other code, or a table whose name was guessed, belongs to someone else", () => {
  beforeEach(function () {
    this.timeout(120_000);
    app = createFixture();
  });

  afterEach(() => destroyFixture());

  it("keeps the root index file and its other exports when the resource's files sit beside it", async function () {
    this.timeout(OP_TIMEOUT);
    await create("order");
    await create("customer");
    flatten("order");
    flatten("customer");
    const others = `export * from "./customer.table";\nexport * from "./customer.api";\nexport const setup = 1;\n`;
    app.write(
      "index.ts",
      `export * from "./order.table";\nexport * from "./order.api";\n${others}`,
    );

    expectOk(await DeleteResource("order", { keepData: true }), "delete");

    expect(app.read("index.ts")).to.equal(others);
    expect(app.exists("order.table.ts")).to.equal(false);
    expect((await ListResources()).map(({ ref }) => ref)).to.deep.equal([
      "customer",
    ]);
  });

  it("keeps the index file of the resource's folder, and what imports it, while it exports other code", async function () {
    this.timeout(OP_TIMEOUT);
    await create("order");
    app.write("order/hooks.ts", "export const onOrder = 1;\n");
    app.write(
      "order/index.ts",
      `${app.read("order/index.ts")}export * from "./hooks";\n`,
    );
    const barrel = app.read("index.ts");

    expectOk(await DeleteResource("order", { keepData: true }), "delete");

    expect(app.read("order/index.ts")).to.equal('export * from "./hooks";\n');
    expect(app.read("index.ts")).to.equal(barrel);
  });

  it("deletes no rows when it cannot read the table's name, and says so", async function () {
    this.timeout(OP_TIMEOUT);
    await create("unreadableTicket");
    app.write(
      "unreadableTicket/database.ts",
      app
        .read("unreadableTicket/database.ts")
        .replace(
          /const tableName = ("[^"]+");/,
          "const TABLES = { tickets: $1 } as const;",
        )
        .replaceAll("tableName", "TABLES.tickets"),
    );
    await guessedTable()
      .insert([{ _id: "g1", title: "Another table's row" }])
      .run();

    try {
      const deleted = await DeleteResource("unreadable-ticket");

      expect(deleted.ok, JSON.stringify(deleted)).to.equal(true);
      expect(await guessedTable().count().run()).to.equal(1);
      expect(
        (deleted.ok ? (deleted.warnings ?? []) : []).map(({ code }) => code),
      ).to.deep.equal(["data_not_dropped"]);
    } finally {
      await guessedTable().delete().run();
    }
  });
});
