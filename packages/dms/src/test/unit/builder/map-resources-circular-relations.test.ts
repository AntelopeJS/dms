import { expect } from "chai";
import type { RelationDescription } from "@antelopejs/interface-database-catalog";
import { GetMapping, MapResources } from "../../../implementations/dms-builder";
import { createFixture, expectOk } from "./harness";
import {
  answerText,
  connectCatalog,
  listing,
  mappingOf,
  removeCatalog,
} from "./helpers/mapped-catalog";
import { Column, Relation } from "./helpers/shop-orders";
import { MODULE, OP_TIMEOUT } from "./mapped-database";

function pointer(
  from: string,
  column: string,
  to: string,
): RelationDescription {
  return Relation(
    from,
    [
      Column("id", "string", { nullable: false }),
      Column("name", "string"),
      Column(column, "string"),
    ],
    [
      {
        name: `${from}_${column}_fkey`,
        from: { relation: `shop.${from}`, columns: [column] },
        to: { relation: `shop.${to}`, columns: ["id"] },
      },
    ],
  );
}

const POINTING_AT_EACH_OTHER = [
  pointer("departments", "manager_id", "employees"),
  pointer("employees", "department_id", "departments"),
];
const DEPARTMENTS = listing("shop.departments", ["name", "manager_id"], {
  label: "name",
});
const EMPLOYEES = listing("shop.employees", ["name", "department_id"], {
  label: "name",
});

/** The tables whose mapping holds a relation column. */
async function relationColumns(): Promise<string[]> {
  return expectOk(await GetMapping("shop", MODULE), "GetMapping").flatMap(
    ({ resource }) =>
      resource.fields.some((field) => field.relation)
        ? [resource.relation]
        : [],
  );
}

describe("mapping two tables that point at each other: a relation column on each side makes their controllers import each other, and the module does not load", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createFixture({ modules: [MODULE] });
    connectCatalog(POINTING_AT_EACH_OTHER);
  });

  after(removeCatalog);

  it("writes one relation column between them, whichever calls map them, and says why the other is plain", async () => {
    const together = await MapResources(mappingOf([DEPARTMENTS, EMPLOYEES]));
    expectOk(together, "MapResources");
    expect(await relationColumns()).to.deep.equal(["shop.departments"]);
    expect(answerText(together)).to.include("shop.employees.department_id");
    expectOk(await MapResources(mappingOf([EMPLOYEES])), "remap of one");
    expect(await relationColumns()).to.deep.equal(["shop.departments"]);
  });

  it("writes one relation column when the call sends both", async () => {
    const departments = {
      ...DEPARTMENTS,
      fields: [
        { column: "name" },
        { column: "manager_id", relation: "shop.employees" },
      ],
    };
    const employees = {
      ...EMPLOYEES,
      fields: [
        { column: "name" },
        { column: "department_id", relation: "shop.departments" },
      ],
    };
    expectOk(
      await MapResources(mappingOf([departments, employees])),
      "MapResources",
    );
    expect(await relationColumns()).to.deep.equal(["shop.departments"]);
  });

  it("keeps a relation column of a table onto itself", async () => {
    const employees = {
      ...EMPLOYEES,
      fields: [
        { column: "name" },
        { column: "department_id", relation: "shop.employees" },
      ],
    };
    expectOk(await MapResources(mappingOf([employees])), "MapResources");
    expect(await relationColumns()).to.deep.equal(["shop.employees"]);
  });
});
