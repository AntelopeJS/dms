import { expect } from "chai";
import type { ResourceRoute } from "@antelopejs/interface-dms-builder";
import {
  ConfigureResource,
  GetMapping,
  MapResources,
} from "../../../implementations/dms-builder";
import {
  setCatalogConnectionsForTests,
  setModuleReloadForTests,
} from "../../../implementations/dms-builder/engine";
import { createFixture, destroyFixture, expectOk } from "./harness";
import { refusalOf } from "./helpers/refusal";
import { DESCRIPTIONS, MODULE, OP_TIMEOUT } from "./mapped-database";
import { reloadedAtOnce } from "./reload-stub";

const ACCOUNTS = "sales.accounts";
const EVERY_ROUTE: ResourceRoute[] = [
  "list",
  "get",
  "select",
  "create",
  "edit",
  "delete",
];
const CATALOG = {
  async ListRelations() {
    return DESCRIPTIONS;
  },
  async DescribeRelations(relations: string[]) {
    return DESCRIPTIONS.filter(({ schema, name }) =>
      relations.includes(`${schema}.${name}`),
    );
  },
};

describe("a module that mirrors a read-only database, mapped from another connection that allows writes: bound to that one instead, its tables would take write routes the first connection refuses", function () {
  this.timeout(OP_TIMEOUT);

  before(async () => {
    createFixture({
      modules: [MODULE],
      connectionAccess: { erp: "read", crm: "read-write" },
    });
    setCatalogConnectionsForTests({ erp: CATALOG, crm: CATALOG });
    setModuleReloadForTests(reloadedAtOnce);
    expectOk(
      await MapResources({
        module: MODULE,
        connection: "erp",
        resources: [
          {
            relation: ACCOUNTS,
            writable: false,
            tableView: false,
            fields: [{ column: "name" }],
          },
        ],
      }),
      "MapResources from erp",
    );
  });

  after(() => {
    setCatalogConnectionsForTests();
    setModuleReloadForTests();
    destroyFixture();
  });

  for (const { mapped, relations } of [
    { mapped: "a table", relations: ["sales.countries"] },
    { mapped: "nothing", relations: [] },
  ]) {
    it(`refuses the other connection when it maps ${mapped}, and keeps the write routes refused`, async () => {
      const refused = await MapResources({
        module: MODULE,
        connection: "crm",
        resources: relations.map((relation) => ({
          relation,
          writable: false,
          tableView: false,
          fields: [{ column: "name" }],
        })),
      });
      expect(refusalOf(refused)).to.include('mirrors the "erp" database');
      expect(
        refusalOf(
          await ConfigureResource("erp/sales/accounts", {
            routes: EVERY_ROUTE,
          }),
        ),
      ).to.include('connection "erp" is read-only');
      expect(
        expectOk(await GetMapping("erp", MODULE), "GetMapping").map(
          ({ resource }) => resource.relation,
        ),
      ).to.deep.equal([ACCOUNTS]);
    });
  }
});
