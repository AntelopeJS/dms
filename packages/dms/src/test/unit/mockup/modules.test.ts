import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  compileSpecWithModules,
  type Json,
  type JsonObject,
  type MockupEvent,
  MockupStore,
  type ModuleContext,
} from "../../../mockup";
import { signalModulesChanged } from "../../../store";
import { eventually } from "../../helpers/mockup-events";
import { DEMO, parsed, refused as issuesOf } from "../../helpers/mockup-issues";
import { moduleContext } from "../../helpers/mockup-modules";
import { validateMockupSpec } from "../../helpers/mockup-spec-schema";

function specWith(modules?: Json): JsonObject {
  return {
    version: 1,
    ...(modules !== undefined && { modules }),
    pages: [
      {
        id: "home",
        title: "Home",
        description: "The app's landing page.",
        tree: [],
      },
    ],
  };
}

async function compiled(spec: JsonObject, running: string[] = []) {
  const context = moduleContext({ running });
  return compileSpecWithModules(DEMO, parsed(spec), {
    load: async () => context,
  });
}

describe("[unit] mockup modules", () => {
  it("warns of a listed catalog module the project does not run, naming its install command at its index and the approved install or its removal as the fix, and not of one it runs (fails when a missing module draws no warning, a running one does, or the fix skips the user's approval)", async () => {
    const { warnings, issues } = await compiled(
      specWith(["mailing", "media"]),
      ["media"],
    );

    expect(issues).to.deep.equal([]);
    expect(warnings).to.deep.equal([
      {
        path: "/modules/0",
        message:
          "modules: the mockup installs mailing (@antelopejs/dms-mailing), which the project does not have: run `ajs project modules add @antelopejs/dms-mailing` in the project, then restart the backend",
        fix: 'ask the user, then call mockup_install_modules with approved: true, which runs `ajs project modules add @antelopejs/dms-mailing`, or remove the module, { "op": "remove", "path": "/modules/0" }',
        title: "Module mailing is not installed",
        hint: "Install the module",
      },
    ]);
  });

  it("refuses an id the catalog lacks at its index, naming it and the catalog's ids (fails when any string is accepted)", async () => {
    const { issues } = await compiled(specWith(["mailing", "billing"]));

    expect(issues.map((issue) => issue.path)).to.deep.equal(["/modules/1"]);
    expect(issues[0]?.message).to.contain('"billing"');
    expect(issues[0]?.message).to.contain("ai, mailing, media, saas");
  });

  it("refuses an id listed twice at its second index only, and not as an unknown id (fails when duplicates pass or the first one is flagged)", () => {
    const issues = issuesOf(specWith(["saas", "media", "saas"]));

    expect(issues.map((issue) => issue.path)).to.deep.equal(["/modules/2"]);
    expect(issues[0]?.message).to.contain("already listed");
    expect(issues[0]?.message).not.to.contain("no module");
  });

  it("refuses a module that is not a string (fails when ids are coerced)", () => {
    expect(issuesOf(specWith([3])).map((issue) => issue.path)).to.deep.equal([
      "/modules/0",
    ]);
    expect(
      issuesOf(specWith("mailing")).map((issue) => issue.path),
    ).to.deep.equal(["/modules"]);
  });

  it("validates catalog and custom module entries in the shipped JSON Schema, accepting valid lists and refusing unknown ids, duplicates, or incomplete custom modules (fails when the schema drops module rules)", () => {
    expect(
      validateMockupSpec(
        specWith([
          "mailing",
          {
            id: "fleet",
            title: "Fleet",
            icon: "i-ph-truck",
            description: "Vehicles",
          },
        ]),
      ),
    ).to.equal(true);
    for (const bad of [
      specWith(["not-in-catalog"]),
      specWith(["mailing", "mailing"]),
      specWith([{ id: "fleet" }]),
      specWith([{ id: "fleet", title: "Fleet", extra: 1 }]),
    ]) {
      expect(validateMockupSpec(bad), JSON.stringify(bad)).to.equal(false);
    }
  });
});

describe("[unit] mockup modules in the store", () => {
  let root: string;
  let context: ModuleContext;
  let store: MockupStore;

  const installed = (state: Awaited<ReturnType<MockupStore["state"]>>) =>
    state?.modules?.map((entry) =>
      entry.kind === "catalog" ? entry.installed : null,
    );

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-mockups-"));
    await mkdir(join(root, DEMO));
    await writeFile(
      join(root, DEMO, "spec.json"),
      JSON.stringify(specWith(["mailing"])),
    );
    context = moduleContext();
    store = new MockupStore(root, undefined, Date.now, async () => context);
  });

  afterEach(async () => {
    store.close();
    await rm(root, { recursive: true, force: true });
  });

  it("hands the modules to the viewer with the warning of a missing one, and keeps the modules while spec.json is unreadable (fails when the viewer's state has no modules or no warning)", async () => {
    const good = await store.state(DEMO);
    await writeFile(join(root, DEMO, "spec.json"), '{ "version": 1, ');
    const broken = await store.state(DEMO);

    expect(good?.modules?.map((entry) => entry.id)).to.deep.equal(["mailing"]);
    expect(good?.warnings.map((warning) => warning.path)).to.deep.equal([
      "/modules/0",
    ]);
    expect(broken?.modules).to.deep.equal(good?.modules);
  });

  it("drops the modules from the state once the spec lists none (fails when a stale list stays)", async () => {
    await store.state(DEMO);
    await writeFile(join(root, DEMO, "spec.json"), JSON.stringify(specWith()));

    expect((await store.state(DEMO))?.modules).to.equal(undefined);
  });

  it("reads the modules again on the next state, so a module installed since shows as running (fails when the state stays as the first read left it)", async () => {
    const before = await store.state(DEMO);
    context = moduleContext({ running: ["mailing"] });
    signalModulesChanged();
    const after = await store.state(DEMO);

    expect(installed(before)).to.deep.equal([false]);
    expect(installed(after)).to.deep.equal([true]);
    expect(after?.warnings).to.deep.equal([]);
  });

  it("sends a subscriber the change as a patch once the modules change (fails when a watched mockup keeps its state after an install)", async () => {
    const events: MockupEvent[] = [];
    const unsubscribe = await store.subscribe(DEMO, (event) =>
      events.push(event),
    );
    context = moduleContext({ running: ["mailing"] });
    signalModulesChanged();
    const patched = await eventually(() =>
      events.some((event) => event.event === "patch"),
    );
    unsubscribe?.();

    expect(patched).to.equal(true);
  });
});

describe("[unit] mockup pages that extend a page of the spec by its full id", () => {
  const paths = (pages: JsonObject[]) =>
    issuesOf({
      version: 1,
      modules: [{ id: "fleet", title: "Fleet" }],
      categories: [{ id: "ops", title: "Ops" }],
      pages: pages.map((page) => ({ title: "Page", tree: [], ...page })),
    }).map((issue) => issue.path);

  it("refuses a module page's and a category page's full id at the extends (fails when only the bare ids and the settings pages' full ids are refused)", () => {
    expect(
      paths([
        { id: "vehicles", module: "fleet" },
        { id: "more", extends: "modules.fleet.vehicles" },
      ]),
    ).to.deep.equal(["/pages/1/extends"]);
    expect(
      paths([
        { id: "orders", category: "ops" },
        { id: "more", extends: "ops.orders" },
      ]),
    ).to.deep.equal(["/pages/1/extends"]);
  });

  it("accepts an extension filed under its target's category with its target's id, and another module's page of the same id (fails when an extension counts as a page of its own, or the module is not read)", () => {
    expect(
      paths([{ id: "orders", category: "ops", extends: "ops.orders" }]),
    ).to.deep.equal([]);
    expect(
      paths([
        { id: "vehicles", module: "fleet" },
        { id: "more", extends: "modules.saas.vehicles" },
      ]),
    ).to.deep.equal([]);
  });
});
