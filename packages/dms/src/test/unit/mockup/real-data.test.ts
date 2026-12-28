import { expect } from "chai";
import { z } from "zod";
import {
  type CompiledSpec,
  compileSpec,
  mockupNameSchema,
  type MockupNode,
  type MockupSpec,
  type MockupSpecPage,
  parseSpec,
} from "../../../mockup";

const DEMO = mockupNameSchema.parse("demo");

const ROWS = [{ title: "Sample 1", price: 10 }];

function linkedPage(extra: Partial<MockupSpecPage> = {}): MockupSpecPage {
  return {
    id: "books",
    title: "Books",
    livePage: { ref: "/books", version: "9f2c1a7b3d0e4a55" },
    liveRoutes: {
      "api-books-revenue": "/api/books/stats/revenue",
      "rows-api-books-list": "/api/books/list",
    },
    fixtures: { "api-books-revenue": null, "rows-api-books-list": ROWS },
    tree: [
      {
        id: "revenue",
        type: "KpiCard",
        options: { title: "Revenue", fetchUrl: "fixture:api-books-revenue" },
      },
      {
        id: "table",
        type: "TableView",
        options: {
          fetchUrl: "fixture:rows-api-books-list",
          columns: { title: { name: "Title", type: "string" } },
        },
      },
    ],
    ...extra,
  };
}

function compile(spec: MockupSpec): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

const kpiSchema = z.object({ options: z.object({ fetchUrl: z.string() }) });
const tableSchema = z.object({
  options: z.object({ source: z.object({ fetchUrl: z.string() }) }),
});

function urlsOf(tree: readonly MockupNode[] | undefined): string[] {
  if (!tree) return [];
  return [
    kpiSchema.parse(tree[0]).options.fetchUrl,
    tableSchema.parse(tree[1]).options.source.fetchUrl,
  ];
}

describe("[unit] mockup live routes", () => {
  it("compiles a linked page on its fixtures", () => {
    const compiled = compile({ version: 1, pages: [linkedPage()] });
    const [page] = compiled.pages;

    expect(compiled.issues).to.deep.equal([]);
    expect(urlsOf(page.tree)).to.deep.equal([
      "/api/mockup/demo/pages/books/fixtures/api-books-revenue",
      "/api/mockup/demo/pages/books/fixtures/rows-api-books-list/rows",
    ]);
    expect(page.paths).to.deep.equal({
      "block-0": "/pages/0/tree/0",
      "block-1": "/pages/0/tree/1",
    });
  });

  it("reads the fixtures alone from a hand-made page", () => {
    const { liveRoutes: _routes, livePage: _page, ...handMade } = linkedPage();
    const [page] = compile({ version: 1, pages: [handMade] }).pages;

    expect(urlsOf(page.tree)).to.deep.equal([
      "/api/mockup/demo/pages/books/fixtures/api-books-revenue",
      "/api/mockup/demo/pages/books/fixtures/rows-api-books-list/rows",
    ]);
  });

  it("refuses a livePage on the envelope", () => {
    const envelope = parseSpec(
      JSON.stringify({
        version: 1,
        livePage: { ref: "/books", version: "1" },
        pages: [linkedPage()],
      }),
    );
    expect(envelope.ok).to.equal(false);
  });
});
