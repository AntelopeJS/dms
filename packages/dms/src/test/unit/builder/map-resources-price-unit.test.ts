import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import type {
  MappedField,
  MappedRelation,
  MappedResource,
} from "@antelopejs/interface-dms-builder";
import type { RelationDescription } from "@antelopejs/interface-database-catalog";
import { GetMapping, MapResources } from "../../../implementations/dms-builder";
import {
  setCatalogConnectionsForTests,
  setModuleReloadForTests,
} from "../../../implementations/dms-builder/engine";
import { defined } from "../../helpers/defined";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { Column, Relation } from "./helpers/shop-orders";
import { projectFile } from "./helpers/project-files";
import { MODULE, OP_TIMEOUT } from "./mapped-database";
import { reloadedAtOnce } from "./reload-stub";

const INVOICES = Relation("invoices", [
  Column("id", "string", { nullable: false }),
  Column("cents", "number", { native: "bigint" }),
  Column("serial_total", "number", { native: "serial" }),
  Column("decimal_amount", "number", { native: "numeric(12,2)" }),
  Column("float_cost", "number", { native: "double precision" }),
  Column("document_price", "number", { native: "double 90%, int 10%" }),
  Column("rethink_price", "number", { native: "NUMBER 100%" }),
  Column("forced_major", "number", { native: "integer" }),
  Column("forced_minor", "number", { native: "numeric(12,2)" }),
]);

const PRICE = { kind: "price" } as const;

const FIELDS: MappedField[] = [
  { column: "cents", display: PRICE },
  { column: "serial_total", display: PRICE },
  { column: "decimal_amount", display: PRICE },
  { column: "float_cost", display: PRICE },
  { column: "document_price", display: PRICE },
  { column: "rethink_price", display: PRICE },
  { column: "forced_major", display: { kind: "price", unit: "major" } },
  { column: "forced_minor", display: { kind: "price", unit: "minor" } },
];

let app: Fixture;

function invoicesInput(
  overrides: Partial<MappedResource> = {},
): Parameters<typeof MapResources>[0] {
  return {
    module: MODULE,
    connection: "shop",
    resources: [
      {
        relation: "shop.invoices",
        label: "id",
        tableView: true,
        writable: false,
        fields: FIELDS,
        ...overrides,
      },
    ],
  };
}

const DATA_API = path.join(
  "modules",
  MODULE,
  "src",
  "shop/invoices/data-api.ts",
);

function dataApi(): string {
  return projectFile(app.root, DATA_API);
}

function columnCode(column: string): string {
  const block = dataApi()
    .split("@Column(")
    .find((chunk) => chunk.includes(`declare ${column}:`));
  return defined(block);
}

async function invoicesMapped(): Promise<MappedRelation> {
  const read = await GetMapping("shop", MODULE);
  expectOk(read, "GetMapping");
  return defined(
    (read.ok ? read.data : []).find(
      (entry) => entry.resource.relation === "shop.invoices",
    ),
  );
}

describe("mapping a price column states the unit its database column stores", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    app = createFixture({ modules: [MODULE] });
    setCatalogConnectionsForTests({
      shop: {
        async ListRelations(): Promise<RelationDescription[]> {
          return [INVOICES];
        },
        async DescribeRelations(
          relations: string[],
        ): Promise<RelationDescription[]> {
          return relations.includes("shop.invoices") ? [INVOICES] : [];
        },
      },
    });
    setModuleReloadForTests(reloadedAtOnce);
  });

  after(() => {
    setCatalogConnectionsForTests();
    setModuleReloadForTests();
    destroyFixture();
  });

  it("writes minor for an integer column and major for a decimal, a float or a column the database only sampled (fails when every price is major, or numeric is minor)", async () => {
    expectOk(await MapResources(invoicesInput()), "MapResources");

    expect(columnCode("cents")).to.include(
      'new DefaultDataTypes.PriceType({ unit: "minor" })',
    );
    expect(columnCode("serial_total")).to.include(
      'new DefaultDataTypes.PriceType({ unit: "minor" })',
    );
    for (const column of [
      "decimal_amount",
      "float_cost",
      "document_price",
      "rethink_price",
    ]) {
      expect(columnCode(column), column).to.include(
        'new DefaultDataTypes.PriceType({ unit: "major" })',
      );
    }
  });

  it("lets the unit a caller states win over the column's native type (fails when the native type overrides display.unit)", async () => {
    expectOk(await MapResources(invoicesInput()), "MapResources");

    expect(columnCode("forced_major")).to.include(
      'new DefaultDataTypes.PriceType({ unit: "major" })',
    );
    expect(columnCode("forced_minor")).to.include(
      'new DefaultDataTypes.PriceType({ unit: "minor" })',
    );
  });

  it("reads the unit back and keeps it when the mapping is sent again, whatever the native type says (fails when a remap re-derives the unit, or drops it)", async () => {
    expectOk(await MapResources(invoicesInput()), "MapResources");
    const read = await invoicesMapped();
    const displayOf = (column: string) =>
      read.resource.fields.find((field) => field.column === column)?.display
        ?.value;

    expect(displayOf("cents")).to.deep.equal({ kind: "price", unit: "minor" });
    expect(displayOf("forced_major")).to.deep.equal({
      kind: "price",
      unit: "major",
    });
    expect(displayOf("forced_minor")).to.deep.equal({
      kind: "price",
      unit: "minor",
    });

    const remapped = await MapResources(
      invoicesInput({
        fields: read.resource.fields
          .filter((field) => read.included.includes(field.column))
          .map((field): MappedField => ({
            column: field.column,
            declared: field.declared.value,
            ...(field.display && { display: field.display.value }),
          })),
      }),
    );
    expectOk(remapped, "MapResources from GetMapping");
    expect(
      remapped.ok && remapped.changes.map((change) => change.diff),
    ).to.deep.equal([]);
    expect(columnCode("forced_major")).to.include('unit: "major"');
    expect(columnCode("forced_minor")).to.include('unit: "minor"');
  });

  it("gives a price written before units existed its column's native unit on a remap (fails when code with no unit reads back as minor)", async () => {
    expectOk(await MapResources(invoicesInput()), "MapResources");
    const stated = /PriceType\(\{ unit: "(?:minor|major)" \}\)/g;
    fs.writeFileSync(
      path.join(app.root, DATA_API),
      dataApi().replaceAll(stated, "PriceType()"),
    );
    expect(columnCode("decimal_amount")).to.include("PriceType()");

    const remapped = await MapResources(
      invoicesInput({
        fields: FIELDS.map(({ column }): MappedField => ({ column })),
      }),
    );
    expectOk(remapped, "MapResources over code with no unit");

    expect(columnCode("decimal_amount")).to.include(
      'new DefaultDataTypes.PriceType({ unit: "major" })',
    );
    expect(columnCode("cents")).to.include(
      'new DefaultDataTypes.PriceType({ unit: "minor" })',
    );
  });
});
