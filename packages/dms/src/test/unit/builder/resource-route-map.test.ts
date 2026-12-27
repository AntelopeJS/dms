import { expect } from "chai";
import type { ResourceRoute } from "@antelopejs/interface-dms-builder";
import {
  ConfigureResource,
  CreateResource,
  GetResourceStructure,
} from "../../../implementations/dms-builder";
import { RESOURCE_ROUTES } from "../../../implementations/dms-builder/engine";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const DATA_API_FILE = "ticket/data-api.ts";
const OP_TIMEOUT = 60_000;
const WITHOUT_EXPORT = RESOURCE_ROUTES.filter((route) => route !== "export");
const WITHOUT_EXPORT_MEMBERS = [
  "list: TableViewRoutes.List",
  "count: TableViewRoutes.Count",
  "countBatch: TableViewRoutes.CountBatch",
  "summary: TableViewRoutes.Summary",
  "get: TableViewRoutes.Get",
  "new: TableViewRoutes.New",
  "import: TableViewRoutes.Import",
  "edit: TableViewRoutes.Edit",
  "delete: TableViewRoutes.Delete",
  "select: TableViewRoutes.Select",
  "archive: TableViewRoutes.Archive",
  "restore: TableViewRoutes.Restore",
];
const GENERATED = "DataController(Ticket, TableViewRoutes.All,";
const HEAD = "@RegisterDataController()";
let app: Fixture;
let generated = "";

function sourceOf(map: string, statements = ""): string {
  return generated
    .replace(GENERATED, () => `DataController(Ticket, ${map},`)
    .replace(HEAD, () => `${statements}${HEAD}`);
}

async function routesRead(): Promise<ResourceRoute[] | undefined> {
  return expectOk(await GetResourceStructure("ticket"), "GetResourceStructure")
    .routes;
}

function writtenMembers(): string[] {
  const map = /DataController\(Ticket, \{([^}]*)\}/.exec(
    app.read(DATA_API_FILE),
  );
  return (map?.[1] ?? "")
    .split(",")
    .map((member) => member.trim())
    .filter(Boolean);
}

describe("[unit] ConfigureResource keeps what an author added to a route map (fails when the map is written again from the routes alone)", function () {
  this.timeout(OP_TIMEOUT);

  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateResource({
        name: "ticket",
        fields: [{ name: "title", dataType: { $dataType: "string" } }],
      }),
      "CreateResource",
    );
    generated = app.read(DATA_API_FILE);
    expect(generated).to.contain(GENERATED);
  });

  after(() => destroyFixture());

  it("keeps a custom member and its comment as routes go and come back", async () => {
    const source = sourceOf(`{
  ...TableViewRoutes.All,
  // the mobile app reads this one
  mine: TableViewRoutes.Get,
}`);
    app.write(DATA_API_FILE, source);

    expectOk(
      await ConfigureResource("ticket", { routes: WITHOUT_EXPORT }),
      "ConfigureResource",
    );
    expect(writtenMembers()).to.deep.equal([
      ...WITHOUT_EXPORT_MEMBERS,
      "// the mobile app reads this one\n  mine: TableViewRoutes.Get",
    ]);
    expect(await routesRead()).to.deep.equal(WITHOUT_EXPORT);

    expectOk(
      await ConfigureResource("ticket", { routes: [...RESOURCE_ROUTES] }),
      "ConfigureResource",
    );
    expect(app.read(DATA_API_FILE)).to.equal(source);
  });

  it("keeps the author's own handler of a route still served", async () => {
    const source = sourceOf(
      "{ ...TableViewRoutes.All, get: ownGet }",
      "const ownGet = TableViewRoutes.Get;\n\n",
    );
    app.write(DATA_API_FILE, source);
    expect(await routesRead(), "All serves every route").to.equal(undefined);

    expectOk(
      await ConfigureResource("ticket", { routes: WITHOUT_EXPORT }),
      "ConfigureResource",
    );
    expect(writtenMembers()).to.deep.equal([
      ...WITHOUT_EXPORT_MEMBERS.filter((entry) => !entry.startsWith("get:")),
      "get: ownGet",
    ]);
  });

  it("reads the routes whose names the author quoted (fails on a map whose quoted names count as no route, which reads as every route)", async () => {
    app.write(
      DATA_API_FILE,
      sourceOf(
        `{ "list": TableViewRoutes.List, 'get': TableViewRoutes.Get, count: TableViewRoutes.Count }`,
      ),
    );
    expect(await routesRead()).to.deep.equal(["list", "get"]);
  });

  it("keeps a spread of the author's own routes", async () => {
    app.write(
      DATA_API_FILE,
      sourceOf(
        "{ ...TableViewRoutes.All, ...extra }",
        "const extra = { mine: TableViewRoutes.Get };\n\n",
      ),
    );

    expectOk(
      await ConfigureResource("ticket", { routes: ["get"] }),
      "ConfigureResource",
    );
    expect(writtenMembers()).to.deep.equal([
      "get: TableViewRoutes.Get",
      "...extra",
    ]);
  });

  for (const { name, map, statements } of [
    {
      name: "a map held in a constant with a custom member",
      map: "served",
      statements:
        "const served = { ...TableViewRoutes.All, mine: TableViewRoutes.Get };\n\n",
    },
    {
      name: "a spread that serves one of the routes itself",
      map: "{ list: TableViewRoutes.List, ...shared }",
      statements: "const shared = { delete: TableViewRoutes.Delete };\n\n",
    },
  ]) {
    it(`refuses ${name} and leaves the file as it was`, async () => {
      const source = sourceOf(map, statements);
      app.write(DATA_API_FILE, source);

      const result = await ConfigureResource("ticket", { routes: ["list"] });

      expect(app.read(DATA_API_FILE)).to.equal(source);
      expect(result.ok ? undefined : result.error.code).to.equal("unsupported");
    });
  }
});
