import { expect } from "chai";
import { AddQuery } from "../../../implementations/dms-builder";
import { expectOk, type Fixture } from "./harness";
import {
  boundOn,
  MODEL_FILE,
  PAGE,
  queryNamed,
  queryShop,
  useQueryShop,
} from "./helpers/query-shop";
import { pointersOf as refusedAt } from "./helpers/refusal";

let app: Fixture;

function addBoundOn(field: string, name?: string) {
  return AddQuery(PAGE, {
    name: "orders",
    resource: "order",
    template: "count",
    params: boundOn(field, name),
  });
}

describe("a bound filter whose field or request parameter has a name the generated code cannot give a variable: used as it is, the filter compares the row with itself or the file no longer parses", () => {
  useQueryShop(["row", "class", "package"]);

  beforeEach(() => {
    app = queryShop();
  });

  it("compares a field named row with the value of the request, not with the row", async function () {
    this.timeout(60_000);
    expectOk(await addBoundOn("row"), "AddQuery");

    expect(app.read(MODEL_FILE)).to.not.contain('row.key("row").eq(row)');
    expect((await queryNamed("orders")).params).to.deep.equal(boundOn("row"));
  });

  for (const field of ["class", "package"]) {
    it(`filters on a field named ${field}, a reserved word`, async function () {
      this.timeout(60_000);
      expectOk(await addBoundOn(field), "AddQuery");

      expect((await queryNamed("orders")).params).to.deep.equal(boundOn(field));
    });
  }

  for (const name of ["class", "model", "_user", "String"]) {
    it(`refuses a request parameter named ${name}, and says where`, async function () {
      this.timeout(60_000);
      expect(refusedAt(await addBoundOn("status", name))).to.deep.equal([
        "/where/0/value/$param/name",
      ]);
    });
  }
});
