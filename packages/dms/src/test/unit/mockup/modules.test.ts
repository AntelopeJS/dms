import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { ListBlockTypes } from "@antelopejs/interface-dms/base/block-types";
import { z } from "zod";
import {
  buildMockupSchema,
  compileSpecWithModules,
  type Json,
  type JsonObject,
  mockupNameSchema,
  MockupStore,
  parseSpec,
} from "../../../mockup";
import { moduleContext } from "../../helpers/mockup-modules";

const DEMO = mockupNameSchema.parse("demo");

function specWith(modules?: Json): JsonObject {
  return {
    version: 1,
    ...(modules !== undefined && { modules }),
    pages: [{ id: "home", title: "Home", tree: [] }],
  };
}

function issuesOf(spec: JsonObject): Array<{ path: string; message: string }> {
  const read = parseSpec(JSON.stringify(spec));
  return read.ok ? [] : read.issues;
}

async function compiled(spec: JsonObject, running: string[] = []) {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const context = moduleContext({ running });
  return compileSpecWithModules(
    DEMO,
    read.spec,
    undefined,
    async () => context,
  );
}

const schemaSchema = z.object({
  properties: z.object({
    modules: z.object({
      type: z.literal("array"),
      uniqueItems: z.literal(true),
      description: z.string(),
      items: z.object({
        anyOf: z.tuple([
          z.object({ enum: z.array(z.string()) }),
          z.object({
            type: z.literal("object"),
            required: z.array(z.string()),
            additionalProperties: z.literal(false),
          }),
        ]),
      }),
    }),
  }),
});

describe("[unit] mockup modules", () => {
  it("states the listed catalog modules with the id, package and icon of their catalog entry, in the spec's order (fails when the state keeps bare ids or reorders them)", async () => {
    const { modules, issues } = await compiled(specWith(["media", "mailing"]));

    expect(issues).to.deep.equal([]);
    expect(modules?.map((entry) => entry.id)).to.deep.equal([
      "media",
      "mailing",
    ]);
    expect(modules?.[0]).to.deep.equal({
      kind: "catalog",
      installed: false,
      id: "media",
      package: "@antelopejs/dms-media",
      icon: "i-ph-images",
      title: "$modules.store.catalog.media.title",
      command: "ajs project modules add @antelopejs/dms-media",
    });
  });

  it("leaves the state without modules when the spec lists none or an empty list (fails when every mockup gets an empty list)", async () => {
    expect((await compiled(specWith())).modules).to.equal(undefined);
    expect((await compiled(specWith([]))).modules).to.equal(undefined);
  });

  it("warns of a listed catalog module the project does not run, naming its install command at its index, and not of one it runs (fails when a missing module draws no warning or a running one does)", async () => {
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

  it("describes the modules in the JSON Schema: unique, an enum of the ids it is given, and what building does with them", () => {
    const schema = schemaSchema.parse(
      buildMockupSchema(ListBlockTypes(), ["mailing", "media", "crm"]),
    );
    const { modules } = schema.properties;
    const [catalog, custom] = modules.items.anyOf;

    expect(catalog.enum).to.deep.equal(["mailing", "media", "crm"]);
    expect(custom.required).to.deep.equal(["id", "title"]);
    expect(modules.description).to.contain("ajs project modules add");
    expect(modules.description).to.contain("mockup_install_modules");
  });

  describe("in the store", () => {
    let root: string;
    let store: MockupStore;

    beforeEach(async () => {
      root = await mkdtemp(join(tmpdir(), "dms-mockups-"));
      await mkdir(join(root, DEMO));
      await writeFile(
        join(root, DEMO, "spec.json"),
        JSON.stringify(specWith(["mailing"])),
      );
      const context = moduleContext();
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

      expect(good?.modules?.map((entry) => entry.id)).to.deep.equal([
        "mailing",
      ]);
      expect(good?.warnings.map((warning) => warning.path)).to.deep.equal([
        "/modules/0",
      ]);
      expect(broken?.modules).to.deep.equal(good?.modules);
    });

    it("drops the modules from the state once the spec lists none (fails when a stale list stays)", async () => {
      await store.state(DEMO);
      await writeFile(
        join(root, DEMO, "spec.json"),
        JSON.stringify(specWith()),
      );

      expect((await store.state(DEMO))?.modules).to.equal(undefined);
    });
  });
});
