import { expect } from "chai";
import {
  compileSpec,
  type Json,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { validateMockupSpec } from "../../helpers/mockup-spec-schema";

const DEMO = mockupNameSchema.parse("demo");

const SPACES: JsonObject[] = [
  { id: "counter", title: "Counter" },
  { id: "handheld", title: "Handheld" },
];

/** A table whose add, edit and details forms open on generated pages of its own page. */
const PAGE_FORMS_TABLE: JsonObject = {
  type: "TableView",
  options: {
    caption: "Stock",
    fetchUrl: "fixture:stock",
    columns: { item: { name: "Item", type: "string", order: 1 } },
    rowActions: { add: true },
    formContainer: { type: "page" },
  },
};

function pageOf(id: string, space?: string, tree: Json[] = []): JsonObject {
  const page: JsonObject = { id, title: id, tree };
  if (space !== undefined) page.space = space;
  return page;
}

function compiled(spec: Json) {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

function issuesOf(spec: Json): string[] {
  const read = parseSpec(JSON.stringify(spec));
  return read.ok ? [] : read.issues.map((issue) => issue.path);
}

describe("[unit] mockup spaces", () => {
  it("carries the spaces and puts each page in its own, the first when it names none, and a generated form page in its host's (fails when a page is left with no space or a form page falls to the first)", () => {
    const stock = {
      ...pageOf("stock", "handheld", [PAGE_FORMS_TABLE]),
      fixtures: { stock: [{ _id: "s1", item: "Cable" }] },
    };
    const state = compiled({
      version: 1,
      spaces: SPACES,
      pages: [pageOf("home"), pageOf("sales", "counter"), stock],
    });

    expect(state.issues).to.deep.equal([]);
    expect(state.spaces).to.deep.equal(SPACES);
    expect(
      Object.fromEntries(state.pages.map((page) => [page.id, page.space])),
    ).to.deep.equal({
      home: "counter",
      sales: "counter",
      stock: "handheld",
      "stock.tree-0.new": "handheld",
    });
  });

  it("compiles a spec with no spaces as before: no spaces and no page space (fails when a mockup without spaces gets one)", () => {
    const state = compiled({ version: 1, pages: [pageOf("home")] });

    expect(state.spaces).to.equal(undefined);
    expect(state.pages[0]).to.not.have.property("space");
  });

  it("refuses a page whose space no entry has, a space id given twice and a space on a spec with none, each at its pointer, as the published schema allows the keys", () => {
    expect(
      issuesOf({
        version: 1,
        spaces: [...SPACES, { id: "counter", title: "Counter again" }],
        pages: [pageOf("home", "kiosk")],
      }),
    ).to.deep.equal(["/spaces/2/id", "/pages/0/space"]);
    expect(
      issuesOf({ version: 1, pages: [pageOf("home", "counter")] }),
    ).to.deep.equal(["/pages/0/space"]);
    expect(
      validateMockupSpec({
        version: 1,
        spaces: SPACES,
        pages: [pageOf("home", "handheld")],
      }),
    ).to.equal(true);
  });
});
