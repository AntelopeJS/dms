import { expect } from "chai";
import { z } from "zod";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
  jsonObjectSchema,
  mockupNameSchema,
  knownModuleIds,
  type ModuleManifest,
  manifestOf,
  manifestPages,
  MODULE_MANIFESTS,
  parseSpec,
} from "../../../mockup";

const DEMO = mockupNameSchema.parse("demo");

const FLEET: Json = {
  id: "fleet",
  title: "Fleet",
  icon: "i-ph-truck",
  pages: ["vehicles", "drivers"],
};

function page(id: string, extra: JsonObject = {}): JsonObject {
  return { id, title: id, tree: [], ...extra };
}

function specOf(modules: Json[], pages: JsonObject[]): JsonObject {
  return { version: 1, modules, pages };
}

function issuesOf(spec: JsonObject): Array<{ path: string; message: string }> {
  const read = parseSpec(JSON.stringify(spec));
  return read.ok ? [] : read.issues;
}

function compiled(spec: JsonObject): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

function manifestFor(id: string): ModuleManifest {
  const manifest = manifestOf(id);
  if (!manifest) throw new Error(`no manifest for ${id}`);
  return manifest;
}

const fetchSchema = z.object({
  source: z.object({ fetchUrl: z.string() }),
});

describe("[unit] mockup module pages compiling", () => {
  const fleetPages = [page("vehicles"), page("drivers")];

  it("compiles catalog and custom modules in the spec's order, with the manifest pages as generated pages over their fixtures (fails when a module lists no manifest page, or a manifest page is a spec page)", () => {
    const result = compiled(specOf(["saas", "database", FLEET], fleetPages));

    expect(result.issues).to.deep.equal([]);
    expect(
      result.modules?.map(({ id, title, icon, package: pkg }) => ({
        id,
        title,
        icon,
        pkg,
      })),
    ).to.deep.equal([
      {
        id: "saas",
        title: "SaaS",
        icon: "i-ph-buildings",
        pkg: "@antelopejs/dms-saas",
      },
      {
        id: "database",
        title: "Database",
        icon: "i-ph-database",
        pkg: "@antelopejs/dms-database",
      },
      {
        id: "fleet",
        title: "Fleet",
        icon: "i-ph-truck",
        pkg: undefined,
      },
    ]);
    const [saas, database, fleet] = result.modules ?? [];
    expect(saas.pages).to.deep.equal([
      "saas-overview",
      "saas-customers",
      "saas-plans",
      "saas-billing",
      "saas-configuration",
    ]);
    expect(saas.categories.map((category) => category.id)).to.deep.equal([
      "saas-catalog",
      "saas-settings",
    ]);
    expect(database.pages).to.deep.equal(["database-diagram", "database-data"]);
    expect(fleet.pages).to.deep.equal(["vehicles", "drivers"]);
    expect(fleet.categories).to.deep.equal([]);
    const brought = [
      ...saas.pages,
      ...(saas.tenant?.pages ?? []),
      ...database.pages,
    ];
    expect(result.pages.map((state) => state.id)).to.deep.equal([
      "vehicles",
      "drivers",
      ...brought,
    ]);
    const generated = result.pages.filter((state) => state.generated);
    expect(generated.map((state) => state.id)).to.deep.equal(brought);
    const plans = result.pages.find((state) => state.id === "saas-plans");
    expect(plans?.category).to.equal("saas-catalog");
    const table = fetchSchema.parse(plans?.tree[1].options);
    expect(table.source.fetchUrl).to.equal(
      "/api/mockup/demo/pages/saas-plans/fixtures/plans/rows",
    );
    expect(result.fixtures.get("saas-plans")?.plans).to.have.length(3);
    expect(plans?.paths["block-0"]).to.equal("/modules/0/tree/0");
  });

  it("lets a spec page with a manifest page's id take its slot: its own tree, listed under the manifest page's category, not generated (fails when the manifest page wins, or the override is listed twice or at the root)", () => {
    const override = page("saas-plans", {
      title: "Our plans",
      tree: [{ type: "Section", options: { title: "Mine" } }],
    });
    const result = compiled(specOf(["saas"], [page("home"), override]));

    expect(result.issues).to.deep.equal([]);
    const plans = result.pages.filter((state) => state.id === "saas-plans");
    expect(plans).to.have.length(1);
    expect(plans[0].title).to.equal("Our plans");
    expect(plans[0].tree[0].options?.title).to.equal("Mine");
    expect(plans[0].generated).to.equal(undefined);
    expect(plans[0].category).to.equal("saas-catalog");
    expect(plans[0].paths["block-0"]).to.equal("/pages/1/tree/0");
    const saas = result.modules?.[0];
    expect(saas?.pages.filter((id) => id === "saas-plans")).to.have.length(1);
    expect(saas?.pages.indexOf("saas-plans")).to.equal(2);
    expect(
      result.pages.find((state) => state.id === "saas-billing")?.generated,
    ).to.equal(true);
  });

  it("does not override a manifest page of a module the spec does not list (fails when a page named like a manifest page leaves its module's menu or brings the module's other pages)", () => {
    const result = compiled(specOf([], [page("saas-plans")]));

    expect(result.modules).to.equal(undefined);
    expect(result.pages.map((state) => state.id)).to.deep.equal(["saas-plans"]);
    expect(result.pages[0].category).to.equal(undefined);
  });

  it("gives a custom module the default icon and no sub-sections or package (fails when a custom module borrows a catalog module's fields)", () => {
    const result = compiled({
      version: 1,
      modules: [{ id: "fleet", title: "Fleet", pages: ["vehicles"] }],
      pages: [page("vehicles")],
    });

    expect(result.modules).to.deep.equal([
      {
        id: "fleet",
        title: "Fleet",
        icon: "i-ph-squares-four",
        categories: [],
        pages: ["vehicles"],
      },
    ]);
  });
});

describe("[unit] mockup tenant-side module pages", () => {
  it("compiles the saas module's tenant side as a Workspace menu of four root pages, and none for a module without one (fails when the tenant side is dropped, carries a category, or leaks into another module)", () => {
    const result = compiled(specOf(["saas", "database"], []));
    const [saas, database] = result.modules ?? [];

    expect(saas.tenant).to.deep.equal({
      title: "Workspace",
      categories: [],
      pages: [
        "saas-workspace-general",
        "saas-workspace-members",
        "saas-workspace-billing",
        "saas-workspace-export",
      ],
    });
    expect(database.tenant).to.equal(undefined);
    expect(result.issues).to.deep.equal([]);
    expect(
      saas.tenant?.pages.every(
        (id) => result.pages.find((state) => state.id === id)?.generated,
      ),
    ).to.equal(true);
  });

  it("lets a spec page take the slot of a tenant-side manifest page, and refuses a category on it (fails when only the platform side's pages can be overridden)", () => {
    const override = page("saas-workspace-members", {
      title: "People",
      tree: [{ type: "Section", options: { title: "Mine" } }],
    });
    const result = compiled(specOf(["saas"], [override]));

    expect(result.issues).to.deep.equal([]);
    const members = result.pages.filter(
      (state) => state.id === "saas-workspace-members",
    );
    expect(members).to.have.length(1);
    expect(members[0].title).to.equal("People");
    expect(members[0].generated).to.equal(undefined);
    expect(result.modules?.[0].tenant?.pages).to.include(
      "saas-workspace-members",
    );
    expect(
      issuesOf(
        specOf(
          ["saas"],
          [page("saas-workspace-members", { category: "elsewhere" })],
        ),
      ).map((issue) => issue.message),
    ).to.include(
      "a module's page is listed under the module: leave category out",
    );
  });
});

describe("[unit] mockup module page issues", () => {
  const pages = [page("vehicles"), page("drivers"), page("saas-plans")];

  function pathsOf(modules: Json[], specPages = pages): string[] {
    return issuesOf(specOf(modules, specPages)).map((issue) => issue.path);
  }

  it("refuses a catalog id the catalog lacks at its index (fails when any string passes)", () => {
    expect(pathsOf(["saas", "billing"], [])).to.deep.equal(["/modules/1"]);
  });

  it("refuses a custom module listed twice at its id, and a catalog id listed twice at the module (fails when only strings are checked for duplicates)", () => {
    const a: Json = { id: "fleet", title: "A", pages: ["vehicles"] };
    const b: Json = { id: "fleet", title: "B", pages: ["drivers"] };

    expect(pathsOf([a, b])).to.deep.equal(["/modules/1/id"]);
    expect(pathsOf(["saas", "saas"], [])).to.deep.equal(["/modules/1"]);
  });

  it("refuses a custom module that takes a catalog id at its id, whether or not the catalog module is listed (fails when the custom module shadows a catalog module)", () => {
    const custom: Json = { id: "saas", title: "Mine", pages: [] };
    const found = issuesOf(specOf([custom], []));

    expect(found.map((issue) => issue.path)).to.deep.equal(["/modules/0/id"]);
    expect(found[0].message).to.contain("is the catalog module's id");
    expect(found[0].message).to.contain("give the custom module another one");
    expect(pathsOf(["saas", custom], [])).to.deep.equal(["/modules/1/id"]);
  });

  it("refuses a custom module page no spec page has at its index in the list (fails when a missing page id passes or the issue lands on the module)", () => {
    const custom: Json = {
      id: "fleet",
      title: "Fleet",
      pages: ["vehicles", "ghost"],
    };

    expect(pathsOf([custom])).to.deep.equal(["/modules/0/pages/1"]);
  });

  it("refuses a page two custom modules list at the second listing only (fails when the first listing is flagged or both pass)", () => {
    const first: Json = { id: "one", title: "One", pages: ["vehicles"] };
    const second: Json = {
      id: "two",
      title: "Two",
      pages: ["drivers", "vehicles"],
    };

    expect(pathsOf([first, second])).to.deep.equal(["/modules/1/pages/1"]);
  });

  it("refuses a custom module listing a page that overrides a listed catalog module's manifest page, at the custom listing (fails when an override is not a listing)", () => {
    const custom: Json = {
      id: "extra",
      title: "Extra",
      pages: ["saas-plans"],
    };

    expect(pathsOf(["saas", custom])).to.deep.equal(["/modules/1/pages/0"]);
    expect(pathsOf([custom])).to.deep.equal([]);
  });

  it("refuses a category on a page a module lists, custom listing or override, at the page's category (fails when only unlisted pages are checked)", () => {
    const custom: Json = { id: "fleet", title: "Fleet", pages: ["vehicles"] };
    const categorised = [
      page("vehicles", { category: "ops" }),
      page("saas-plans", { category: "ops" }),
      page("drivers", { category: "ops" }),
    ];
    const spec: JsonObject = {
      ...specOf(["saas", custom], categorised),
      categories: [{ id: "ops", title: "Ops" }],
    };
    const found = issuesOf(spec);

    expect(found.map((issue) => issue.path)).to.deep.equal([
      "/pages/0/category",
      "/pages/1/category",
    ]);
    expect(found[0].message).to.contain("leave category out");
  });
});

describe("[unit] mockup module manifests", () => {
  const catalogIds = knownModuleIds();

  it("holds one manifest per bundled catalog id (fails when a catalog module has no manifest, or a manifest has no catalog entry)", () => {
    expect(Object.keys(MODULE_MANIFESTS).sort()).to.deep.equal(
      [...catalogIds].sort(),
    );
  });

  for (const id of catalogIds) {
    const manifest = manifestFor(id);
    const sides = [
      { side: "platform", ...manifest },
      ...(manifest.tenant ? [{ side: "tenant", ...manifest.tenant }] : []),
    ];
    for (const { side, categories, pages } of sides) {
      it(`keeps the ${id} manifest's ${side} side's page ids under its own prefix, its categories declared and its pages compiling with no issue (fails when a page id can meet an app page's or a page names a missing category)`, () => {
        const declared = new Set(categories.map((category) => category.id));

        for (const entry of pages) {
          expect(entry.id.startsWith(`${id}-`), entry.id).to.equal(true);
          if (entry.category !== undefined) {
            expect(declared.has(entry.category), entry.id).to.equal(true);
          }
        }
        const result = compiled(
          jsonObjectSchema.parse({ version: 1, categories, pages }),
        );
        expect(result.issues).to.deep.equal([]);
        expect(result.pages.map((state) => state.id)).to.deep.equal(
          pages.map((entry) => entry.id),
        );
      });
    }
  }

  it("keeps the page ids of both sides of a manifest apart (fails when a tenant page reuses a platform page's id and one overrides the other)", () => {
    for (const id of catalogIds) {
      const ids = manifestPages(manifestFor(id)).map((entry) => entry.id);
      expect(new Set(ids).size, id).to.equal(ids.length);
    }
  });

  it("carries pages for saas and database only (fails when a module with no content yet lists empty pages)", () => {
    const withPages = catalogIds.filter(
      (id) => manifestFor(id).pages.length > 0,
    );

    expect(withPages).to.deep.equal(["database", "saas"]);
  });
});
