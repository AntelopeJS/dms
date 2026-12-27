import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const DEMO = mockupNameSchema.parse("demo");

const ROWS = [
  { _id: "s1", store: "Lyon", size40: 12, size41: 8 },
  { _id: "s2", store: "Nantes", size40: 4, size41: 10 },
];

const COLUMNS = {
  store: { name: "Store", type: "string", order: 1, editable: false },
  size40: { name: "40", type: "number", order: 2 },
  size41: { name: "41", type: "number", order: 3 },
};

function specOf(options: JsonObject): Json {
  return {
    version: 1,
    pages: [
      {
        id: "home",
        title: "Home",
        description: "Stock",
        fixtures: { rows: ROWS, one: { store: "Lyon" } },
        tree: [
          {
            type: "Matrix",
            options: {
              fetchUrl: "fixture:rows",
              rowIdKey: "_id",
              columns: COLUMNS,
              ...options,
            },
          },
        ],
      },
    ],
  };
}

function compile(options: JsonObject): CompiledSpec {
  const read = parseSpec(JSON.stringify(specOf(options)));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

const matrixSchema = z.object({
  location: z.string(),
  columns: z.array(
    z.object({ id: z.string(), editable: z.boolean().optional() }),
  ),
  formComponents: z.record(z.string(), z.unknown()),
  source: z.object({ fetchUrl: z.string() }),
  saveUrl: z.string().optional(),
  saveMode: z.string().optional(),
});

function matrixOf(compiled: CompiledSpec) {
  return matrixSchema.parse(compiled.pages[0]?.tree[0]?.options);
}

const ROWS_URL = "/api/mockup/demo/pages/home/fixtures/rows/rows";

describe("[unit] mockup Matrix", () => {
  it("builds the grid as the real Matrix serves it: a location, a column array and the table's form components (fails when the options reach the renderer as written, a fetchUrl and a columns record)", () => {
    const compiled = compile({});

    expect(compiled.issues).to.deep.equal([]);
    const matrix = matrixOf(compiled);
    expect(matrix.location).to.equal(ROWS_URL);
    expect(matrix.source.fetchUrl).to.equal(ROWS_URL);
    expect(matrix.columns.map(({ id }) => id)).to.deep.equal([
      "store",
      "size40",
      "size41",
    ]);
    expect(matrix.columns.map(({ editable }) => editable)).to.deep.equal([
      false,
      true,
      true,
    ]);
    expect(matrix.formComponents).to.deep.equal({});
    expect(matrix.saveUrl).to.equal(undefined);
  });

  it("sends the changes of a grid with a saveUrl to its fixture's save route, in the save mode it asks for (fails when saveUrl is dropped, so no save bar can draw)", () => {
    const compiled = compile({ saveUrl: "fixture:rows", saveMode: "staged" });

    expect(compiled.issues).to.deep.equal([]);
    const matrix = matrixOf(compiled);
    expect(matrix.saveUrl).to.equal(`${ROWS_URL}/save`);
    expect(matrix.saveMode).to.equal("staged");
  });

  it("refuses a saveUrl whose fixture is no rows, at saveUrl (fails when the grid builds and every save answers 404)", () => {
    expect(
      compile({ saveUrl: "fixture:one" }).issues.map(({ path }) => path),
    ).to.deep.equal(["/pages/0/tree/0/options/saveUrl"]);
  });

  it("opens the page a tab's `to` names and refuses one the spec lacks, as a table does (fails when the grid keeps page:<id>, which no click follows)", () => {
    const tab = (id: string, page: string): JsonObject => ({
      id,
      label: id,
      to: `page:${page}`,
    });
    const linked = compile({ tabs: [tab("all", "home")] });
    const lost = compile({ tabs: [tab("all", "home"), tab("lost", "nope")] });

    expect(linked.issues).to.deep.equal([]);
    expect(linked.pages[0]?.links).to.deep.equal(["home"]);
    expect(JSON.stringify(linked.pages[0]?.tree)).to.contain(
      '"to":"/studio/demo?page=home"',
    );
    expect(lost.issues.map((issue) => issue.path)).to.deep.equal([
      "/pages/0/tree/0/options/tabs/1/to",
    ]);
  });

  it("refuses a fetchUrl that names no fixture, a column type no data type has and a key the grid lacks", () => {
    const issues = compile({
      fetchUrl: "/api/stock",
      columns: { store: { type: "nonsense" } },
      colour: "red",
    }).issues.map(({ path }) => path);

    expect(issues).to.include.members([
      "/pages/0/tree/0/options/fetchUrl",
      "/pages/0/tree/0/options",
    ]);
  });
});

describe("[unit] mockup Matrix save route", () => {
  const served = serveMockupRoutes(JSON.stringify(specOf({})));
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("answers a posted save with no refusal and keeps nothing (fails when the route is absent, so a grid with a saveUrl fails its save)", async () => {
    const saved = await owner.post(
      `${BASE}/desk/pages/home/fixtures/rows/rows/save`,
      {
        changes: [{ rowId: "s1", columnId: "size40", value: 13, previous: 12 }],
      },
    );

    expect(saved.data).to.deep.equal({});
  });
});
