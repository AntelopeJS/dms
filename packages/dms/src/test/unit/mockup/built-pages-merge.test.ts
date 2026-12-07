import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  CategorySummary,
  PageStructure,
} from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { saveSpec } from "../../../mcp/tools/mockup-support";
import {
  addBuiltPages,
  type JsonObject,
  jsonObjectSchema,
  type MockupSpec,
  mockupNameSchema,
  specSchema,
  withBuiltPages,
} from "../../../mockup";
import {
  type BlockDraft,
  stubPages,
  structureOf,
} from "../../helpers/live-page";

const KPI: BlockDraft[] = [
  {
    name: "revenue",
    type: "KpiCard",
    config: { title: "Revenue", fetchUrl: "/api/books/revenue" },
  },
];

const CATEGORIES: CategorySummary[] = [
  { ref: "pages", displayName: "$menu.section.pages", section: true },
  { ref: "sales", displayName: "Sales", section: true },
];

/** A built page of the app with id `id`, filed in `section` at `order` of its category. */
function built(
  ref: string,
  id: string,
  section: string,
  order: number,
): PageStructure {
  const structure = structureOf(ref, KPI);
  return {
    ...structure,
    page: { ...structure.page, id, category: section, section, order },
  };
}

/** The project's pages, listed out of the menu's order, its Home away from `/`. */
const APP: PageStructure[] = [
  built("/orders", "orders", "sales", 1),
  built("/reports", "reports", "pages", 1),
  built("/home", "home", "pages", 0),
];

const NAME = mockupNameSchema.parse("clients");

/** The AI's own page. */
const CLIENTS: JsonObject = {
  id: "clients",
  title: "Clients",
  description: "Lists the clients.",
  category: "billing",
  tree: [],
};

/** A spec as the AI writes it: its own pages only, none of the app's. */
const AI_SPEC: JsonObject = {
  version: 1,
  title: "Clients",
  categories: [{ id: "billing", title: "Billing" }],
  pages: [CLIENTS],
};

function parsed(spec: JsonObject): MockupSpec {
  return specSchema.parse(spec);
}

describe("[unit] withBuiltPages: a spec the AI wrote starts from the app's pages", () => {
  const live = stubPages(APP, undefined, CATEGORIES);

  it("adds every page the project built, linked and in menu order under its section, and keeps the AI's pages as written (fails when an AI-written spec keeps its own pages alone, or a built page lands unlinked or out of order)", async () => {
    const spec = parsed(await withBuiltPages(AI_SPEC, NAME, live));

    expect(spec.pages.map(({ id }) => id)).to.deep.equal([
      "clients",
      "home",
      "reports",
      "orders",
    ]);
    expect(spec.pages.map(({ livePage }) => livePage?.ref)).to.deep.equal([
      undefined,
      "/home",
      "/reports",
      "/orders",
    ]);
    expect(spec.pages.at(-1)?.category).to.equal("sales");
    expect(spec.categories?.map(({ id }) => id)).to.deep.equal([
      "billing",
      "sales",
    ]);
    expect(spec.pages[0]).to.deep.equal(parsed(AI_SPEC).pages[0]);
  });

  it("adds no page the spec already copies or extends, and answers the very spec once it holds them all (fails when a copied or extended page is drawn twice, or a second pass rewrites the spec)", async () => {
    const first = await withBuiltPages(
      {
        ...AI_SPEC,
        pages: [
          CLIENTS,
          {
            id: "my-orders",
            title: "Orders, tagged",
            extends: "sales.orders",
            tree: [],
          },
        ],
      },
      NAME,
      live,
    );
    const ids = parsed(first).pages.map(({ id }) => id);

    expect(ids).to.deep.equal(["clients", "my-orders", "home", "reports"]);
    expect(await withBuiltPages(first, NAME, live)).to.equal(first);
  });
});

describe("[unit] saving and opening a spec written without the app's pages", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "dms-built-pages-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const specOnDisk = async (): Promise<MockupSpec> =>
    specSchema.parse(
      jsonObjectSchema.parse(
        JSON.parse(await readFile(join(dir, NAME, "spec.json"), "utf8")),
      ),
    );

  it("mockup_write_spec saves the AI's spec with the app's pages added (fails when the AI's save skips them)", async () => {
    await saveSpec(
      dir,
      NAME,
      AI_SPEC,
      {},
      stubPages(APP, undefined, CATEGORIES),
    );

    expect((await specOnDisk()).pages.map(({ id }) => id)).to.deep.equal([
      "clients",
      "home",
      "reports",
      "orders",
    ]);
  });

  it("opening a spec written straight to disk adds the app's pages to the file (fails when only a create seeds them)", async () => {
    await mkdir(join(dir, NAME));
    await writeFile(join(dir, NAME, "spec.json"), JSON.stringify(AI_SPEC));

    await addBuiltPages(dir, NAME, stubPages(APP, undefined, CATEGORIES));

    expect((await specOnDisk()).pages.map(({ id }) => id)).to.deep.equal([
      "clients",
      "home",
      "reports",
      "orders",
    ]);
  });
});
