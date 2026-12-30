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

const CATEGORIES: JsonObject[] = [
  { id: "sales", title: "Sales", icon: "i-ph-shopping-cart" },
  { id: "admin", title: "Admin" },
];

function pageOf(id: string, category?: string): JsonObject {
  const page: JsonObject = { id, title: id, tree: [] };
  if (category !== undefined) page.category = category;
  return page;
}

function issuesOf(spec: Json): string[] {
  const read = parseSpec(JSON.stringify(spec));
  return read.ok ? [] : read.issues.map((issue) => issue.path);
}

describe("[unit] mockup sections", () => {
  it("carries the spec's categories, in order, and each page's category into the compiled state (fails when a spec with categories is refused or they are dropped)", () => {
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        categories: CATEGORIES,
        pages: [
          pageOf("home"),
          pageOf("orders", "sales"),
          pageOf("users", "admin"),
        ],
      }),
    );
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    const compiled = compileSpec(DEMO, read.spec);

    expect(compiled.categories).to.deep.equal(CATEGORIES);
    expect(compiled.pages.map((page) => page.category)).to.deep.equal([
      undefined,
      "sales",
      "admin",
    ]);
  });

  it("refuses a page whose category no entry has and a category id given twice, each at its pointer", () => {
    expect(
      issuesOf({
        version: 1,
        categories: [...CATEGORIES, { id: "sales", title: "Sales again" }],
        pages: [pageOf("home", "billing")],
      }),
    ).to.deep.equal(["/categories/2/id", "/pages/0/category"]);
    expect(
      issuesOf({ version: 1, pages: [pageOf("home", "sales")] }),
    ).to.deep.equal(["/pages/0/category"]);
  });

  it("accepts placement footer on a category and carries it into the compiled state, and refuses any other value at its pointer", () => {
    const pinned = { id: "help", title: "Help", placement: "footer" };
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        categories: [pinned],
        pages: [pageOf("home")],
      }),
    );
    if (!read.ok) throw new Error(JSON.stringify(read.issues));

    expect(compileSpec(DEMO, read.spec).categories).to.deep.equal([pinned]);
    expect(
      issuesOf({
        version: 1,
        categories: [{ ...pinned, placement: "header" }],
        pages: [pageOf("home")],
      }),
    ).to.deep.equal(["/categories/0/placement"]);
  });

  it("validates categories, footer placement, and page category in the shipped JSON Schema (fails when the schema drops category rules)", () => {
    expect(
      validateMockupSpec({
        version: 1,
        categories: [
          ...CATEGORIES,
          { id: "help", title: "Help", placement: "footer" },
        ],
        pages: [pageOf("home", "sales")],
      }),
    ).to.equal(true);
    for (const bad of [
      { version: 1, categories: [{ id: "sales" }], pages: [] },
      {
        version: 1,
        categories: [{ id: "help", title: "Help", placement: "header" }],
        pages: [],
      },
      {
        version: 1,
        categories: [{ id: "sales", title: "Sales", extra: 1 }],
        pages: [],
      },
      {
        version: 1,
        pages: [{ id: "home", title: "Home", category: 1, tree: [] }],
      },
    ]) {
      expect(validateMockupSpec(bad), JSON.stringify(bad)).to.equal(false);
    }
  });
});
