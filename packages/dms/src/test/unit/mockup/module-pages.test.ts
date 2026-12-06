import { expect } from "chai";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
  compileModules,
  mockupNameSchema,
  moduleStates,
  parseSpec,
} from "../../../mockup";
import {
  moduleContext,
  SAAS_MODULE_ID,
  saasRegistry,
} from "../../helpers/mockup-modules";

const DEMO = mockupNameSchema.parse("demo");

const FLEET: Json = { id: "fleet", title: "Fleet", icon: "i-ph-truck" };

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

function pathsOf(spec: JsonObject): string[] {
  return issuesOf(spec).map((issue) => issue.path);
}

/** Where a spec's modules are refused: by the parse, else by the catalog it is read against. */
function moduleIssuePathsOf(spec: JsonObject): string[] {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) return read.issues.map((issue) => issue.path);
  return compileModules(read.spec.modules ?? [], moduleContext()).issues.map(
    (issue) => issue.path,
  );
}

function compiled(spec: JsonObject): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

describe("[unit] mockup module pages", () => {
  it("accepts catalog modules, a custom module, a page of a module and a page that extends an existing one (fails when `module` or `extends` is an unknown key of a page)", () => {
    const spec = specOf(
      ["saas", "mailing", FLEET],
      [
        page("vehicles", { module: "fleet" }),
        page("seats", { extends: "settings.workspace.members", order: 2 }),
        page("banner", { extends: "saas.billing", before: "table" }),
        page("footer", { extends: "orders.list", after: "table" }),
      ],
    );

    expect(issuesOf(spec)).to.deep.equal([]);
  });

  it("refuses a `module` no listed module has, naming the page's field (fails when a typo in a module id passes or lands on the module list)", () => {
    const found = issuesOf(
      specOf(["saas"], [page("vehicles", { module: "fleet" })]),
    );

    expect(found.map((issue) => issue.path)).to.deep.equal(["/pages/0/module"]);
    expect(found[0]?.message).to.contain('"fleet"');
  });

  it("takes a listed catalog module as a `module` as well as a custom one (fails when only custom modules can hold pages)", () => {
    expect(
      pathsOf(specOf(["mailing"], [page("campaigns", { module: "mailing" })])),
    ).to.deep.equal([]);
  });

  it("refuses `module` with `extends`, at `extends` (fails when a page is added to a module and extends another page at once)", () => {
    expect(
      pathsOf(
        specOf(
          [FLEET],
          [page("a", { module: "fleet", extends: "orders.list" })],
        ),
      ),
    ).to.deep.equal(["/pages/0/extends"]);
  });

  it("refuses a `category` on a page of a module, at `category` (fails when a module page sits in an app section)", () => {
    const spec: JsonObject = {
      ...specOf([FLEET], [page("a", { module: "fleet", category: "ops" })]),
      categories: [{ id: "ops", title: "Ops" }],
    };

    expect(pathsOf(spec)).to.deep.equal(["/pages/0/category"]);
  });

  it("refuses `before`, `after` and `order` on a page that extends nothing, each at its field (fails when a placement of nothing is accepted)", () => {
    expect(
      pathsOf(
        specOf([], [page("a", { before: "table", after: "form", order: 1 })]),
      ).sort(),
    ).to.deep.equal(["/pages/0/after", "/pages/0/before", "/pages/0/order"]);
  });

  it("refuses `before` and `after` together at `after` (fails when an extension has two anchors)", () => {
    expect(
      pathsOf(
        specOf(
          [],
          [page("a", { extends: "orders.list", before: "x", after: "y" })],
        ),
      ),
    ).to.deep.equal(["/pages/0/after"]);
  });

  it("refuses an `extends` naming a page of the spec, at `extends`, itself or another (fails when a mockup extends its own pages)", () => {
    const spec = specOf(
      [],
      [
        page("orders"),
        page("self", { extends: "self" }),
        page("other", { extends: "orders" }),
      ],
    );

    expect(pathsOf(spec)).to.deep.equal([
      "/pages/1/extends",
      "/pages/2/extends",
    ]);
  });

  it("refuses an `extends` or an anchor that is no dotted id, and a `module` that is no slug (fails when free text reaches the compiler)", () => {
    expect(
      pathsOf(specOf([], [page("a", { extends: "orders list" })])),
    ).to.deep.equal(["/pages/0/extends"]);
    expect(
      pathsOf(
        specOf([], [page("a", { extends: "orders.list", before: ".table" })]),
      ),
    ).to.deep.equal(["/pages/0/before"]);
    expect([
      ...new Set(pathsOf(specOf([FLEET], [page("a", { module: "Fleet!" })]))),
    ]).to.deep.equal(["/pages/0/module"]);
  });

  it("no longer takes a `pages` list on a custom module (fails when the old module-root listing is still accepted)", () => {
    expect(
      pathsOf(
        specOf(
          [{ id: "fleet", title: "Fleet", pages: ["vehicles"] }],
          [page("vehicles")],
        ),
      ),
    ).to.deep.equal(["/modules/0"]);
  });

  it("keeps refusing an unknown catalog id, a module listed twice and a custom module with a catalog id (fails when the module list is no longer checked)", () => {
    expect(moduleIssuePathsOf(specOf(["saas", "billing"], []))).to.deep.equal([
      "/modules/1",
    ]);
    expect(moduleIssuePathsOf(specOf(["saas", "saas"], []))).to.deep.equal([
      "/modules/1",
    ]);
    expect(
      moduleIssuePathsOf(specOf([FLEET, { id: "fleet", title: "Again" }], [])),
    ).to.deep.equal(["/modules/1/id"]);
    expect(
      moduleIssuePathsOf(specOf([{ id: "saas", title: "Mine" }], [])),
    ).to.deep.equal(["/modules/0/id"]);
  });
});

describe("[unit] mockup module page compiling", () => {
  it("compiles a module's pages in the module, owner-only, with no category, and an app page in the app (fails when a module page lands in the app or keeps a category)", () => {
    const result = compiled(
      specOf(
        [FLEET],
        [
          page("home"),
          page("vehicles", { module: "fleet" }),
          page("drivers", { module: "fleet" }),
        ],
      ),
    );

    expect(result.issues).to.deep.equal([]);
    expect(result.pages.map((state) => [state.id, state.place])).to.deep.equal([
      ["home", { kind: "app" }],
      ["vehicles", { kind: "module", module: "fleet" }],
      ["drivers", { kind: "module", module: "fleet" }],
    ]);
    expect(
      result.pages.every((state) => state.category === undefined),
    ).to.equal(true);
  });

  it("keeps a sub-page of a module's page, and its generated form page, in that module (fails when a detail page leaves the module's sidebar)", () => {
    const result = compiled(
      specOf(
        [FLEET],
        [
          page("vehicles", { module: "fleet" }),
          page("vehicle", { parent: "vehicles", menu: false }),
        ],
      ),
    );

    expect(result.pages.map((state) => state.place)).to.deep.equal([
      { kind: "module", module: "fleet" },
      { kind: "module", module: "fleet" },
    ]);
  });

  it("states each module of the spec in its order: a running catalog module from what it registers, a missing one as the store entry with its command, a custom one from its entry (fails when the order or a state's kind is lost, or a missing module is drawn as installed)", () => {
    const read = parseSpec(
      JSON.stringify(specOf(["saas", "mailing", FLEET], [])),
    );
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    const states = moduleStates(
      read.spec.modules ?? [],
      moduleContext({
        running: ["saas"],
        registry: saasRegistry(SAAS_MODULE_ID),
      }),
    );

    expect(
      states.map((state) => [
        state.id,
        state.kind,
        state.kind === "catalog" ? state.installed : null,
      ]),
    ).to.deep.equal([
      ["saas", "catalog", true],
      ["mailing", "catalog", false],
      ["fleet", "custom", null],
    ]);
    expect(states[0]).to.include({
      installed: true,
      title: "SaaS",
      icon: "i-ph-buildings",
      package: "@antelopejs/dms-saas",
      tenancy: true,
    });
    expect(states[1]).to.deep.equal({
      kind: "catalog",
      installed: false,
      id: "mailing",
      package: "@antelopejs/dms-mailing",
      icon: "i-ph-envelope-simple",
      title: "$modules.store.catalog.mailing.title",
      command: "ajs project modules add @antelopejs/dms-mailing",
    });
    expect(states[2]).to.deep.equal({
      kind: "custom",
      id: "fleet",
      title: "Fleet",
      icon: "i-ph-truck",
      installed: false,
    });
  });

  it("draws no page of a catalog module the spec lists but adds nothing to (fails when an installed module brings its own pages into the viewer)", () => {
    const result = compiled(specOf(["saas", "database"], [page("home")]));

    expect(result.pages.map((state) => state.id)).to.deep.equal(["home"]);
  });

  it("gives a custom module the default icon, no package and its description (fails when a custom module borrows a catalog module's fields)", () => {
    const states = moduleStates(
      [{ id: "fleet", title: "Fleet", description: "Vans" }],
      moduleContext(),
    );

    expect(states).to.deep.equal([
      {
        kind: "custom",
        id: "fleet",
        title: "Fleet",
        icon: "i-ph-squares-four",
        description: "Vans",
        installed: false,
      },
    ]);
  });
});
