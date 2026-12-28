import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  CategorySummary,
  PageStructure,
} from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import {
  compileSpec,
  type JsonObject,
  jsonObjectSchema,
  type LivePages,
  mockupNameSchema,
  parseSpec,
  type MockupSpec,
  seedOwnedPages,
  specSchema,
} from "../../../mockup";
import {
  type BlockDraft,
  stubPages,
  structureOf,
} from "../../helpers/live-page";
import {
  MOCKUP_API,
  type ServedMockups,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const DESK = JSON.stringify({
  version: 1,
  title: "Desk",
  pages: [{ id: "home", title: "Home", tree: [] }],
});

const KPI: BlockDraft[] = [
  {
    name: "revenue",
    type: "KpiCard",
    config: { title: "Revenue", fetchUrl: "/api/books/revenue" },
  },
];
const CHANGED: BlockDraft[] = [
  {
    name: "refunds",
    type: "KpiCard",
    config: { title: "Refunds", fetchUrl: "/api/books/refunds" },
  },
  {
    name: "orders",
    type: "KpiCard",
    config: { title: "Orders", fetchUrl: "/api/books/orders" },
  },
];

const CATEGORIES: CategorySummary[] = [
  { ref: "pages", displayName: "$menu.section.pages", section: true },
  { ref: "sales", displayName: "Sales", section: true },
];

const namedSchema = z.object({ name: z.string() });
const sourceSchema = z.object({ spec: jsonObjectSchema, digest: z.string() });

/** The blank template of a mockup titled `title`: what a project without pages gets. */
function blankOf(title: string): JsonObject {
  return {
    version: 1,
    title,
    pages: [{ id: "home", title: "Home", tree: [] }],
  };
}

/** A built page of the app, filed in `section` at `order` of its category. */
function built(
  ref: string,
  section: string,
  order: number,
  extra: Partial<PageStructure["page"]> = {},
  blocks: BlockDraft[] = KPI,
): PageStructure {
  const structure = structureOf(ref, blocks);
  return {
    ...structure,
    page: {
      ...structure.page,
      category: section,
      section,
      order,
      ...extra,
    },
  };
}

/** The project's pages, listed out of the menu's order. */
const APP: PageStructure[] = [
  built("/orders", "sales", 1),
  built("/dashboard", "pages", 2),
  built("/", "pages", 0),
  built("/reports", "pages", 1),
];

async function create(
  { owner }: ServedMockups,
  title: string,
): Promise<string> {
  const answer = await owner.post(MOCKUP_API, { title });
  expect(answer.status).to.equal(200);
  return namedSchema.parse(answer.data).name;
}

async function specOf(
  { dir }: ServedMockups,
  name: string,
): Promise<MockupSpec> {
  return specSchema.parse(
    JSON.parse(await readFile(join(dir, "mockups", name, "spec.json"), "utf8")),
  );
}

async function rawSpecOf(
  { dir }: ServedMockups,
  name: string,
): Promise<JsonObject> {
  return jsonObjectSchema.parse(
    JSON.parse(await readFile(join(dir, "mockups", name, "spec.json"), "utf8")),
  );
}

function issuesOf(name: string, spec: JsonObject): unknown[] {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) return read.issues;
  return compileSpec(mockupNameSchema.parse(name), read.spec).issues;
}

describe("[unit] POST /api/mockup: a blank mockup starts from the project's pages", () => {
  const live = stubPages(
    [...APP, built("/crm", "pages", 3)],
    undefined,
    CATEGORIES,
    new Map([["/crm", "crm"]]),
  );
  const served = serveMockupRoutes(DESK, undefined, live);

  it("converts the home page and each other page of the project, linked and in menu order, with no empty placeholder left (fails an implementation that appends to the blank spec, skips the livePage link, or walks the pages in listing order)", async () => {
    const name = await create(served(), "Front Desk");

    const spec = await specOf(served(), name);

    expect(spec.pages.map(({ id }) => id)).to.deep.equal([
      "home",
      "reports",
      "dashboard",
      "orders",
    ]);
    expect(spec.pages.map(({ livePage }) => livePage?.ref)).to.deep.equal([
      "/",
      "/reports",
      "/dashboard",
      "/orders",
    ]);
    expect(spec.title).to.equal("Front Desk");
    expect(spec.pages[0]?.tree.map(({ id }) => id)).to.deep.equal(["revenue"]);
    expect(spec.pages.at(-1)?.category).to.equal("sales");
    expect(spec.categories?.map(({ title }) => title)).to.deep.equal(["Sales"]);
    expect(issuesOf(name, await rawSpecOf(served(), name))).to.deep.equal([]);
  });

  it("leaves a module's page out (fails an implementation that converts every listed page)", async () => {
    const name = await create(served(), "Modules");

    const refs = (await specOf(served(), name)).pages.map(
      ({ livePage }) => livePage?.ref,
    );

    expect(refs).to.not.include("/crm");
    expect(refs).to.have.length(4);
  });

  it("keeps the converted pages and adds `data` when a connection is given (fails an implementation that seeds only a mockup with no connection, or writes `data` over the pages)", async () => {
    const answer = await served().owner.post(MOCKUP_API, {
      title: "Linked",
      connection: { id: "crm", access: "read-write" },
    });
    const name = namedSchema.parse(answer.data).name;

    const spec = await rawSpecOf(served(), name);

    expect(spec.data).to.deep.equal({
      connection: "crm",
      access: "read-write",
    });
    expect(specSchema.parse(spec).pages.map(({ id }) => id)).to.deep.equal([
      "home",
      "reports",
      "dashboard",
      "orders",
    ]);
  });

  it("rewrites a linked page from a changed built page on a replace, keeping its id and place (fails when the sync drops the id, moves the page or keeps the old blocks)", async () => {
    const name = await create(served(), "Sync");
    const before = await specOf(served(), name);
    live.structures.set("/reports", {
      ...built("/reports", "pages", 1, {}, CHANGED),
      version: "fedcba9876543210",
    });
    try {
      const read = sourceSchema.parse(
        (await served().owner.get(`${MOCKUP_API}/${name}/spec`)).data,
      );

      const answer = await served().owner.post(`${MOCKUP_API}/from-page`, {
        pageRef: "/reports",
        mockup: name,
        replace: true,
        digest: read.digest,
      });

      expect(answer.status).to.equal(200);
      const after = await specOf(served(), name);
      expect(after.pages.map(({ id }) => id)).to.deep.equal(
        before.pages.map(({ id }) => id),
      );
      expect(after.pages[1]?.livePage?.version).to.equal("fedcba9876543210");
      expect(after.pages[1]?.tree.map(({ id }) => id)).to.deep.equal([
        "refunds",
        "orders",
      ]);
    } finally {
      live.structures.set("/reports", built("/reports", "pages", 1));
    }
  });

  it("rewrites a linked page whose built page did not change on a replace, restoring it as built (fails a sync that skips an unchanged page)", async () => {
    const name = await create(served(), "Resync");
    const edited = await rawSpecOf(served(), name);
    await writeFile(
      join(served().dir, "mockups", name, "spec.json"),
      JSON.stringify({
        ...edited,
        pages: z
          .array(jsonObjectSchema)
          .parse(edited.pages)
          .map((page) => (page.id === "orders" ? { ...page, tree: [] } : page)),
      }),
    );
    const read = sourceSchema.parse(
      (await served().owner.get(`${MOCKUP_API}/${name}/spec`)).data,
    );

    const answer = await served().owner.post(`${MOCKUP_API}/from-page`, {
      pageRef: "/orders",
      mockup: name,
      replace: true,
      digest: read.digest,
    });

    expect(answer.status).to.equal(200);
    const after = await specOf(served(), name);
    const orders = after.pages.find(({ id }) => id === "orders");
    expect(orders?.tree.map(({ id }) => id)).to.deep.equal(["revenue"]);
    expect(after.pages.map(({ id }) => id)).to.deep.equal([
      "home",
      "reports",
      "dashboard",
      "orders",
    ]);
  });
});

/** A suite that serves `live` and expects a blank create to equal today's blank spec. */
function expectsBlank(description: string, live: LivePages): void {
  describe(`[unit] POST /api/mockup: a blank mockup ${description}`, () => {
    const served = serveMockupRoutes(DESK, undefined, live);

    it("keeps the blank spec byte for byte (fails an implementation that drops the placeholder with nothing to replace it)", async () => {
      const name = await create(served(), "Plain");

      expect(await rawSpecOf(served(), name)).to.deep.equal(blankOf("Plain"));
      expect(
        await readFile(
          join(served().dir, "mockups", name, "spec.json"),
          "utf8",
        ),
      ).to.equal(`${JSON.stringify(blankOf("Plain"), null, 2)}\n`);
    });
  });
}

const FAILING: LivePages = {
  ...stubPages([], undefined, CATEGORIES),
  listPages: () => Promise.reject(new Error("the builder is off")),
};

expectsBlank("when the pages cannot be listed", FAILING);
expectsBlank(
  "when the project owns no page, only its modules do",
  stubPages(
    [built("/crm", "pages", 1)],
    undefined,
    CATEGORIES,
    new Map([["/crm", "crm"]]),
  ),
);
expectsBlank(
  "when no page structure can be read",
  (() => {
    const live = stubPages(APP, undefined, CATEGORIES);
    return {
      ...live,
      pageStructure: () =>
        Promise.resolve({
          ok: false,
          error: { code: "unsupported", detail: "unreadable" },
        }),
    } satisfies LivePages;
  })(),
);
describe("[unit] seedOwnedPages: a spec that would have issues", () => {
  it("adds the built pages to a template whose own issue they do not cause, keeping that issue as written (fails an implementation that refuses every spec with an issue, so a spec written with one never gets the app's pages)", async () => {
    const template = {
      ...blankOf("Scripted"),
      sidebar: {
        widgets: [{ id: "promo", html: "<script>window.alert(1)</script>" }],
      },
    };

    const seeded = await seedOwnedPages(
      template,
      mockupNameSchema.parse("scripted"),
      stubPages(APP, undefined, CATEGORIES),
    );

    expect(seeded.sidebar).to.deep.equal(template.sidebar);
    expect(z.array(z.unknown()).parse(seeded.pages)).to.have.length(4);
  });

  it("answers the template unchanged when an added page has an issue (fails an implementation that returns the converted spec without compiling it)", async () => {
    const home = built("/", "pages", 0);
    const template = blankOf("Unlinked");

    const seeded = await seedOwnedPages(
      template,
      mockupNameSchema.parse("unlinked"),
      stubPages(
        [{ ...home, page: { ...home.page, ref: "" } }],
        undefined,
        CATEGORIES,
      ),
    );

    expect(seeded).to.deep.equal(template);
  });
});

describe("[unit] POST /api/mockup: a blank mockup when one page cannot be read", () => {
  const live = stubPages(APP, undefined, CATEGORIES);
  const served = serveMockupRoutes(DESK, undefined, {
    ...live,
    pageStructure: (ref) =>
      ref === "/reports"
        ? Promise.reject(new Error("the file does not parse"))
        : live.pageStructure(ref),
  });

  it("skips that page and converts the others (fails an implementation that throws or aborts on one unreadable page)", async () => {
    const name = await create(served(), "Partial");

    const spec = await specOf(served(), name);

    expect(spec.pages.map(({ id }) => id)).to.deep.equal([
      "home",
      "dashboard",
      "orders",
    ]);
  });
});

describe("[unit] seedOwnedPages: the sections and the order of the app's menu", () => {
  const SECTIONS_NAME = mockupNameSchema.parse("menu");
  const SECTIONS_BLANK = { version: 1, title: "Menu", pages: [] };

  it("keeps apart two modules' sections of one id (fails when the pages of the second are filed under the first one's title)", async () => {
    const sections: CategorySummary[] = ["crm", "hr"].map((module) => ({
      ref: `modules.${module}.overview`,
      displayName: module.toUpperCase(),
      section: true,
    }));
    const pages = stubPages(
      sections.map(({ ref }, index) => {
        const structure = structureOf(`/p${index}`, KPI);
        return {
          ...structure,
          page: { ...structure.page, category: ref, section: ref },
        };
      }),
      undefined,
      sections,
    );

    const spec = specSchema.parse(
      await seedOwnedPages(SECTIONS_BLANK, SECTIONS_NAME, pages),
    );

    expect(
      spec.pages.map(
        ({ category }) =>
          spec.categories?.find(({ id }) => id === category)?.title,
      ),
    ).to.deep.equal(["CRM", "HR"]);
  });

  it("orders the pages as the app's menu does: titles by code unit, and a page whose category the builder cannot resolve last (fails on a locale's order, or on such a page sorted among the root's sections)", async () => {
    const titled = (
      ref: string,
      displayName: string,
      category: string,
    ): PageStructure => {
      const structure = structureOf(ref, KPI);
      return {
        ...structure,
        page: { ...structure.page, displayName, category },
      };
    };
    const pages = stubPages(
      [
        titled("/lost", "Aardvark", ""),
        titled("/e", "Éclairs", "pages"),
        titled("/a", "apple", "pages"),
        titled("/z", "Zoo", "pages"),
        titled("/b", "Banana", "pages"),
      ],
      undefined,
      [{ ref: "pages", displayName: "Pages", section: true }],
    );

    const spec = specSchema.parse(
      await seedOwnedPages(SECTIONS_BLANK, SECTIONS_NAME, pages),
    );

    expect(spec.pages.map(({ title }) => title)).to.deep.equal([
      "Banana",
      "Zoo",
      "apple",
      "Éclairs",
      "Aardvark",
    ]);
  });
});
