import { expect } from "chai";
import {
  compileSpecWithModules,
  type JsonObject,
  type MockupPageState,
  mockupNameSchema,
  moduleStates,
  parseSpec,
  stateParts,
} from "../../../mockup";
import {
  liveBlock,
  livePages,
  moduleContext,
  registeredPage,
  saasContext,
  saasRegistry,
  SAAS_MODULE_ID,
} from "../../helpers/mockup-modules";

const DEMO = mockupNameSchema.parse("demo");

const BILLING_PAGE = "saas.billing";
const REGISTRY_WITH_PAGES = (() => {
  const registry = saasRegistry(SAAS_MODULE_ID);
  return {
    ...registry,
    pages: [
      ...registry.pages,
      {
        fullId: BILLING_PAGE,
        title: "Billing",
        hidden: false,
        owner: SAAS_MODULE_ID,
        module: "saas",
        blocks: [],
      },
    ],
  };
})();

function specOf(modules: unknown[] | undefined, pages: JsonObject[]) {
  const read = parseSpec(
    JSON.stringify({
      version: 1,
      ...(modules !== undefined && { modules }),
      pages,
    }),
  );
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return read.spec;
}

const HOME: JsonObject = { id: "home", title: "Home", tree: [] };

function compile(
  modules: unknown[] | undefined,
  context: ReturnType<typeof moduleContext>,
  pages: JsonObject[] = [HOME],
) {
  return compileSpecWithModules(
    DEMO,
    specOf(modules, pages),
    undefined,
    async () => context,
  );
}

function pageOf(
  pages: readonly MockupPageState[],
  id: string,
): MockupPageState | undefined {
  return pages.find((page) => page.id === id);
}

describe("[unit] the modules a mockup has beside the spec's", () => {
  it("states a catalog module the project runs and the spec does not list as installed, after the spec's modules and in the catalog's order (fails when only the spec's list is read, or the unlisted ones come first)", () => {
    const context = moduleContext({
      running: ["media", "saas", "ai"],
      registry: saasRegistry(SAAS_MODULE_ID),
    });

    const states = moduleStates(
      [{ id: "fleet", title: "Fleet" }, "mailing"],
      context,
    );

    expect(
      states.map((state) => [
        state.id,
        state.kind === "catalog" ? state.installed : "custom",
      ]),
    ).to.deep.equal([
      ["fleet", "custom"],
      ["mailing", false],
      ["ai", true],
      ["media", true],
      ["saas", true],
    ]);
  });

  it("states a running module the spec lists once, where the spec lists it (fails when a listed running module is stated again after the spec's)", () => {
    const context = moduleContext({
      running: ["media", "saas"],
      registry: saasRegistry(SAAS_MODULE_ID),
    });

    expect(
      moduleStates(["saas"], context).map((state) => state.id),
    ).to.deep.equal(["saas", "media"]);
  });

  it("states a mockup that lists no module with the modules the project runs, and with none when it runs none (fails when a spec without `modules` shows no installed module)", async () => {
    const running = await compile(undefined, saasContext());
    const bare = await compile(undefined, moduleContext());

    expect(running.modules?.map((state) => state.id)).to.deep.equal(["saas"]);
    expect(bare).to.not.have.property("modules");
  });

  it("lists exactly the catalog modules the project neither runs nor the spec lists as absent (fails when a listed module that is not installed, or an installed one, is absent, or the list holds an id the catalog lacks)", async () => {
    const compiled = await compile(
      ["mailing"],
      moduleContext({
        running: ["saas"],
        registry: saasRegistry(SAAS_MODULE_ID),
      }),
    );

    expect(compiled.absentModules).to.deep.equal(["ai", "media"]);
  });

  it("names no absent module when the mockup has every catalog module or no catalog was read (fails when the key is an empty list)", async () => {
    const all = await compile(
      ["ai", "mailing", "media"],
      moduleContext({
        running: ["saas"],
        registry: saasRegistry(SAAS_MODULE_ID),
      }),
    );
    const unread = await compile(undefined, moduleContext({ catalog: [] }));

    expect(all).to.not.have.property("absentModules");
    expect(unread).to.not.have.property("absentModules");
  });

  it("lists a page that extends a page of a running module the spec does not list in that module's root (fails when only the spec's listed modules own a menu)", async () => {
    const compiled = await compile(
      undefined,
      moduleContext({
        running: ["saas"],
        registry: REGISTRY_WITH_PAGES,
      }),
      [
        HOME,
        {
          id: "billing-extra",
          title: "Extra",
          extends: BILLING_PAGE,
          tree: [],
        },
      ],
    );

    expect(pageOf(compiled.pages, "billing-extra")?.place).to.deep.equal({
      kind: "extension",
      target: BILLING_PAGE,
      menu: { module: "saas" },
    });
  });

  it("lists a page that extends a page of a module the project does not run in the app's menu (fails when any first segment is taken for a module)", async () => {
    const compiled = await compile(undefined, moduleContext(), [
      HOME,
      { id: "billing-extra", title: "Extra", extends: BILLING_PAGE, tree: [] },
    ]);

    expect(pageOf(compiled.pages, "billing-extra")?.place).to.deep.equal({
      kind: "extension",
      target: BILLING_PAGE,
      menu: "app",
    });
  });
});

describe("[unit] the pages an installed module owns in a mockup's state", () => {
  it("carries the pages the loader read, in its order, into the state and its parts (fails when the viewer never learns the pages of an installed module)", async () => {
    const first = registeredPage("saas.billing", [liveBlock("table")]);
    const second = registeredPage("saas.plans", [liveBlock("form")]);

    const compiled = await compile(
      undefined,
      moduleContext({
        running: ["saas"],
        registry: saasRegistry(SAAS_MODULE_ID),
        modulePages: livePages(first, second),
      }),
    );

    expect(compiled.modulePages).to.deep.equal([first, second]);
    expect(stateParts(compiled).modulePages).to.deep.equal([first, second]);
  });

  it("leaves the key out when the loader read none (fails when an empty list is carried, which every viewer then keeps)", async () => {
    const asked = await compile(
      undefined,
      moduleContext({ modulePages: livePages() }),
    );
    const unasked = await compile(undefined, moduleContext());

    expect(asked).to.not.have.property("modulePages");
    expect(unasked).to.not.have.property("modulePages");
    expect(stateParts(unasked)).to.not.have.property("modulePages");
  });
});

describe("[unit] a custom module in a mockup's state", () => {
  it("states a custom module as installed when the registries hold a root with its id and as to install otherwise (fails when a built custom module stays to install, or any root, whatever its id, installs it)", () => {
    const fleetRoot = {
      id: "fleet",
      title: "Fleet",
      icon: "i-ph-truck",
      description: "Vehicles and drivers.",
      owner: "fleet-module",
    };
    const installedOf = (
      modules: Parameters<typeof moduleStates>[0],
      context: ReturnType<typeof moduleContext>,
    ) =>
      moduleStates(modules, context).map((state) => [
        state.id,
        state.kind === "custom" ? state.installed : null,
      ]);
    const built = moduleContext({
      registry: { ...saasRegistry(SAAS_MODULE_ID), modules: [fleetRoot] },
    });

    expect(
      installedOf(
        [
          { id: "fleet", title: "Fleet" },
          { id: "depot", title: "Depot" },
        ],
        built,
      ),
    ).to.deep.equal([
      ["fleet", true],
      ["depot", false],
    ]);
    expect(
      installedOf([{ id: "fleet", title: "Fleet" }], moduleContext()),
    ).to.deep.equal([["fleet", false]]);
  });
});
