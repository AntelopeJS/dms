import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  AddField,
  ConfigureField,
  CreateResource,
  GetResourceStructure,
  ListResources,
  RemoveField,
} from "../../../implementations/dms-builder";
import type { ResourceStructure } from "@antelopejs/interface-dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const MODEL_FILE = "order/database.ts";
const OP_TIMEOUT = 60_000;

let app: Fixture;

async function order(): Promise<ResourceStructure> {
  return expectOk(await GetResourceStructure("order"), "GetResourceStructure");
}

async function fieldNamed(name: string) {
  const found = (await order()).fields.find((field) => field.name === name);
  if (!found) {
    throw new Error(`no field named ${name} on order`);
  }
  return found;
}

function emitsTheResourceAndAddsFields(): void {
  it("emits a table, a model and a data API, and lists the resource", async function () {
    this.timeout(OP_TIMEOUT);
    const structure = await order();
    expect(structure.className).to.equal("Order");
    expect(structure.tableName).to.equal("orders");
    expect(structure.route).to.equal("/api/order");

    expect(app.exists("order/database.ts")).to.equal(true);
    expect(app.exists("order/data-api.ts")).to.equal(true);
    expect(app.read(MODEL_FILE)).to.contain("export class Order extends Table");
    expect(app.read(MODEL_FILE)).to.contain("export class OrderModel extends");

    const listed = await ListResources();
    expect(listed.map((resource) => resource.ref)).to.include("order");
  });

  it("adds a field with the aspects a source will need", async function () {
    this.timeout(OP_TIMEOUT);
    const added = expectOk(
      await AddField("order", {
        name: "status",
        label: "Status",
        dataType: { $dataType: "string" },
        sortable: true,
        filterable: true,
      }),
      "AddField",
    );

    expect(added.path).to.equal("order#status");
    expect(app.read(MODEL_FILE)).to.contain(
      '@Field("string") declare status: string;',
    );

    const field = await fieldNamed("status");
    expect(field.sortable, "a source may order on it").to.equal(true);
    expect(field.filterable, "a source may filter on it").to.equal(true);
    expect(field.searchable).to.equal(false);
    expect(field.dataType).to.deep.equal({ $dataType: "string" });
  });

  it("adds a field the CSV export includes", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await AddField("order", {
        name: "reference",
        dataType: { $dataType: "string" },
        exported: true,
      }),
      "AddField",
    );

    expect((await fieldNamed("reference")).exported).to.equal(true);
  });

  it("adds a field mandatory on the routes it names", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await AddField("order", {
        name: "customer",
        dataType: { $dataType: "string" },
        mandatory: ["new"],
      }),
      "AddField",
    );

    expect((await fieldNamed("customer")).mandatory).to.deep.equal(["new"]);
  });

  it("adds the field an archive marks", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await AddField("order", {
        name: "archived",
        dataType: { $dataType: "boolean" },
        archiveField: true,
      }),
      "AddField",
    );

    expect((await fieldNamed("archived")).archiveField).to.equal(true);
  });

  it("leaves an archive field out of the column filters", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await AddField("order", {
        name: "closed",
        dataType: { $dataType: "boolean" },
        archiveField: true,
        filterable: true,
      }),
      "AddField",
    );
    expect((await fieldNamed("closed")).filterable).to.equal(false);

    expectOk(
      await ConfigureField("order#closed", { filterable: true }),
      "ConfigureField",
    );
    const closed = await fieldNamed("closed");
    expect(closed.archiveField).to.equal(true);
    expect(closed.filterable).to.equal(false);
  });
}

function createsChangesAndRemovesFields(): void {
  it("creates a resource whose field the CSV export includes", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await CreateResource({
        name: "invoice",
        fields: [
          { name: "title", dataType: { $dataType: "string" }, exported: true },
        ],
      }),
      "CreateResource",
    );

    const title = expectOk(
      await GetResourceStructure("invoice"),
      "GetResourceStructure",
    ).fields.find((field) => field.name === "title");
    expect(title?.exported).to.equal(true);
  });

  it("changes one aspect without rewriting the rest of the field", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await ConfigureField("order#status", { searchable: true }),
      "ConfigureField",
    );

    const field = await fieldNamed("status");
    expect(field.searchable).to.equal(true);
    expect(field.sortable, "the aspects it already had are kept").to.equal(
      true,
    );
    expect(field.label).to.equal("Status");
  });

  it("refuses a field name the DataController already owns", async function () {
    this.timeout(OP_TIMEOUT);
    const result = await AddField("order", {
      name: "_id",
      label: "Id",
      dataType: { $dataType: "string" },
    });

    expect(result.ok).to.equal(false);
    if (!result.ok) {
      expect(result.error.code).to.equal("invalid_config");
    }
  });

  it("refuses adding a field whose name is not a plain identifier, so a crafted name cannot inject members into the generated DataAPI class (fails when AddField emits field.name into data-api.ts unquoted)", async function () {
    this.timeout(OP_TIMEOUT);
    const crafted =
      "pwned: string; static evil = ((globalThis as any).__DMS_FIELD_INJECTION__ = true); declare junk";
    const result = await AddField("order", {
      name: crafted,
      dataType: { $dataType: "string" },
    });

    expect(result.ok, "the crafted field name was accepted").to.equal(false);
    if (!result.ok && result.error.code === "invalid_config") {
      const message = result.error.issues
        .map((issue) => issue.message)
        .join(" ");
      expect(message, "the refusal names the field").to.contain("pwned");
    } else {
      throw new Error(`expected invalid_config, got ${JSON.stringify(result)}`);
    }
    expect(
      app.read("order/data-api.ts"),
      "nothing of the crafted name reached the generated file",
    ).to.not.contain("static evil");
  });

  it("refuses creating a resource whose field name is not a plain identifier (fails when CreateResource emits field.name into data-api.ts unquoted)", async function () {
    this.timeout(OP_TIMEOUT);
    const crafted =
      "pwned: string; static evil = ((globalThis as any).__DMS_FIELD_INJECTION__ = true); declare junk";
    const result = await CreateResource({
      name: "widget",
      fields: [{ name: crafted, dataType: { $dataType: "string" } }],
    });

    expect(result.ok, "the crafted field name was accepted").to.equal(false);
    if (!result.ok && result.error.code === "invalid_config") {
      const message = result.error.issues
        .map((issue) => issue.message)
        .join(" ");
      expect(message, "the refusal names the field").to.contain("pwned");
    } else {
      throw new Error(`expected invalid_config, got ${JSON.stringify(result)}`);
    }
    expect(
      app.exists("widget/data-api.ts"),
      "no resource file was written",
    ).to.equal(false);
  });

  it("drops a field from the table when it is removed", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(await RemoveField("order#status"), "RemoveField");

    expect(app.read(MODEL_FILE)).to.not.contain("declare status");
    expect((await order()).fields.map((field) => field.name)).to.not.include(
      "status",
    );
  });
}

function refusesAValueItCannotWrite(): void {
  it("refuses a data type that holds a block the catalog does not know, whichever operation writes it (fails when one throws)", async function () {
    this.timeout(OP_TIMEOUT);
    const dataType = {
      $dataType: "string",
      config: { note: { $block: { type: "NoSuchBlock" } } },
    };
    const results = [
      await CreateResource({
        name: "widget",
        fields: [{ name: "note", dataType }],
      }),
      await AddField("order", { name: "note", dataType }),
      await ConfigureField("order#amount", { dataType }),
    ];
    for (const result of results) {
      expect(result).to.deep.equal({
        ok: false,
        error: {
          code: "invalid_config",
          issues: [
            { pointer: "", message: 'unknown block type "NoSuchBlock"' },
          ],
        },
      });
    }
  });
}

function keepsAResourceInItsFolder(): void {
  it("refuses a resource whose name leads out of the folder it is created in, whichever folder that is, and writes nothing (fails when the name is joined to the folder unchecked)", async function () {
    this.timeout(OP_TIMEOUT);
    const fields = [{ name: "title", dataType: { $dataType: "string" } }];
    const barrel = app.read("index.ts");
    for (const { name, location } of [
      { name: "../stray" },
      { name: "../../stray", location: "order" },
      { name: "nested/../../stray" },
    ]) {
      const result = await CreateResource({ name, location, fields });
      expect(result.ok, name).to.equal(false);
      expect(!result.ok && result.error.code, name).to.equal("invalid_config");
    }
    expect(fs.existsSync(path.join(app.root, "stray"))).to.equal(false);
    expect(app.read("index.ts")).to.equal(barrel);
  });

  it("refuses a resource placed through a link that leaves the sources, and creates one in a nested folder of them (fails when the path is compared before its links are followed, or when every nested name is refused)", async function () {
    this.timeout(OP_TIMEOUT);
    const fields = [{ name: "title", dataType: { $dataType: "string" } }];
    const outside = path.join(app.root, "elsewhere");
    const link = path.join(app.root, "src", "linked");
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, link, "junction");
    try {
      const refused = await CreateResource({
        name: "stray",
        location: "linked",
        fields,
      });
      expect(!refused.ok && refused.error.code).to.equal("invalid_config");
      expect(fs.existsSync(path.join(outside, "stray"))).to.equal(false);
    } finally {
      fs.rmSync(link);
    }
    expectOk(
      await CreateResource({ name: "nested/invoice", fields }),
      "CreateResource in a nested folder",
    );
    expect(app.exists("nested/invoice/database.ts")).to.equal(true);
  });
}

describe("resources and their fields, what a data source reads from and the source editor offers as measures, groupings and filters, including the aspects that decide whether a field may be sorted or filtered on at all", () => {
  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateResource({
        name: "order",
        fields: [
          {
            name: "amount",
            label: "Amount",
            dataType: { $dataType: "number" },
          },
        ],
      }),
      "CreateResource",
    );
  });

  after(() => destroyFixture());

  emitsTheResourceAndAddsFields();
  createsChangesAndRemovesFields();
  refusesAValueItCannotWrite();
  keepsAResourceInItsFolder();
});
