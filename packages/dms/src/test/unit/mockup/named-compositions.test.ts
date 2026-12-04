import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { availableParallelism, loadavg, tmpdir } from "node:os";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { ValidateBlockOptions } from "@antelopejs/interface-dms/base/block-types";
import { MAX_COMPOSITION_DEPTH } from "@antelopejs/interface-dms/base/composition";
import { z } from "zod";
import {
  compileSpec,
  HISTORY_LIMIT,
  type Json,
  keepDefinitions,
  type JsonObject,
  mockupNameSchema,
  MockupStore,
  parseSpec,
  readVersions,
  writeSpec,
} from "../../../mockup";
import { readDefinitions } from "../../../utils/named-compositions";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";

const DESK = mockupNameSchema.parse("desk");
/** How long a directory watch takes to start: fs.watch lost 3 of 30 writes made as it started, none of 60 made 20 ms later. */
const WATCH_START_MS = 100;
/** How long a test waits for a watched write's event before it writes again, which only heavy load may need. */
const REWRITE_MS = 2000;
const MAX_WRITES = 2;
/** The load average past which a watch may take longer than {@link WATCH_START_MS} to start: losses were seen at 20 to 33 on 12 cores. */
const HEAVY_LOAD = availableParallelism() * 1.5;
const BANNER = "loyalty-banner";
const COMPONENTS_API = `${MOCKUP_API}-components/${BANNER}/history`;

function definitionOf(title: string, meter = false): JsonObject {
  return {
    props: { title: { default: title } },
    tree: {
      component: "DmsCardPanel",
      children: [
        { component: "DmsSectionHeader", props: { title: "$props.title" } },
        ...(meter
          ? [
              {
                component: "DmsMeterBar",
                props: { segments: [{ value: 70 }, { value: 30 }] },
              },
            ]
          : []),
      ],
    },
  };
}

function instanceOf(props?: JsonObject): Json {
  return {
    type: "Composition",
    options: { uses: BANNER, ...(props && { props }) },
  };
}

/** The V6 mockup: one instance on Customers, one on Dashboard with its own title. */
function shopSpec(title = "Shop"): JsonObject {
  return {
    version: 1,
    title,
    pages: [
      { id: "customers", title: "Customers", tree: [instanceOf()] },
      {
        id: "dashboard",
        title: "Dashboard",
        tree: [instanceOf({ title: "Club members" })],
      },
    ],
  };
}

async function writeDefinitionText(
  projectRoot: string,
  text: string,
): Promise<void> {
  const directory = join(projectRoot, "design", "components");
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, `${BANNER}.json`), text);
}

function writeDefinition(
  projectRoot: string,
  definition: JsonObject,
): Promise<void> {
  return writeDefinitionText(projectRoot, JSON.stringify(definition));
}

const drawnSchema = z.object({
  component: z.string(),
  props: z.object({ title: z.string().optional() }).optional(),
});
const treeSchema = z.object({
  component: z.literal("DmsCardPanel"),
  children: z.array(drawnSchema),
});
const pageSchema = z.object({
  tree: z.array(
    z.object({ options: z.object({ tree: treeSchema.optional() }).loose() }),
  ),
});

/** What each page's instance draws: its atoms, a section header with its title. */
function drawnOf(pages: unknown[]): string[] {
  return pages.map((page) => {
    const tree = pageSchema.parse(page).tree[0]?.options.tree;
    if (!tree) return "not drawn";
    return tree.children
      .map(({ component, props }) =>
        props?.title ? `${component}("${props.title}")` : component,
      )
      .join(" + ");
  });
}

async function compiled(projectRoot: string, spec: JsonObject) {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(
    DESK,
    read.spec,
    undefined,
    undefined,
    await readDefinitions(projectRoot),
  );
}

describe("[unit] named compositions", () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = await mkdtemp(join(tmpdir(), "dms-named-compositions-"));
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it("draws both instances with the definition, and both follow an edit of it, each keeping its own props (fails when an instance copies the definition or drops its props)", async () => {
    await writeDefinition(projectRoot, definitionOf("Loyalty programme"));
    const before = await compiled(projectRoot, shopSpec());

    await writeDefinition(projectRoot, definitionOf("Loyalty programme", true));
    const after = await compiled(projectRoot, shopSpec());

    expect([before.issues, after.issues]).to.deep.equal([[], []]);
    expect(drawnOf(before.pages)).to.deep.equal([
      'DmsSectionHeader("Loyalty programme")',
      'DmsSectionHeader("Club members")',
    ]);
    expect(drawnOf(after.pages)).to.deep.equal([
      'DmsSectionHeader("Loyalty programme") + DmsMeterBar',
      'DmsSectionHeader("Club members") + DmsMeterBar',
    ]);
  });

  it("refuses an instance prop the definition does not declare, a missing definition, and a prop value outside an atom's contract, at the instance's options (fails when any is drawn silently)", async () => {
    await writeDefinition(projectRoot, {
      props: { title: {}, tone: { default: "warning" } },
      tree: {
        component: "DmsStatusPill",
        props: { label: "$props.title", tone: "$props.tone" },
      },
    });
    const spec: JsonObject = {
      version: 1,
      pages: [
        {
          id: "home",
          title: "Home",
          tree: [
            instanceOf({ subtitle: "x" }),
            { type: "Composition", options: { uses: "missing-banner" } },
            instanceOf({ tone: "<script>" }),
          ],
        },
      ],
    };

    const { issues, pages } = await compiled(projectRoot, spec);

    expect(issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/tree/0/options/props/subtitle",
      "/pages/0/tree/1/options/uses",
      "/pages/0/tree/2/options/props",
    ]);
    expect(issues[1]?.message).to.contain(
      "design/components/missing-banner.json is missing",
    );
    expect(z.object({ tree: z.array(z.unknown()) }).parse(pages[0]).tree[1])
      .to.have.nested.property("options")
      .that.deep.equals({ uses: "missing-banner" });
  });

  it("names an undeclared prop at a JSON pointer that escapes its ~ and / (fails when the issue points at another member)", async () => {
    await writeDefinition(projectRoot, definitionOf("Loyalty programme"));
    const { issues } = await compiled(projectRoot, {
      version: 1,
      pages: [
        {
          id: "home",
          title: "Home",
          tree: [instanceOf({ "a/b~c": "x" })],
        },
      ],
    });

    expect(issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/tree/0/options/props/a~1b~0c",
    ]);
  });

  it("refuses a definition that draws outside the atoms' contract or refers to a prop it does not declare (fails when a definition passes a script tag or an unknown prop through)", async () => {
    await writeDefinition(projectRoot, {
      tree: { component: "DmsCardPanel", props: { as: "script" } },
    });
    const outside = await readDefinitions(projectRoot);
    await writeDefinition(projectRoot, {
      tree: { component: "DmsCardPanel", props: { title: "$props.title" } },
    });
    const unknown = await readDefinitions(projectRoot);

    expect(outside.get(BANNER)).to.include({ ok: false });
    expect(unknown.get(BANNER)).to.deep.equal({
      ok: false,
      reason: "its tree refers to props it does not declare: title",
    });
  });

  it("reads a spec that uses a named composition as version 1, valid against the published spec schema (fails when uses needs a new spec version or the schema refuses it)", () => {
    const read = parseSpec(JSON.stringify(shopSpec()));
    const validate = new Ajv2020({ strict: false }).compile(MOCKUP_SPEC_SCHEMA);

    expect(read.ok).to.equal(true);
    expect(validate(shopSpec()), JSON.stringify(validate.errors)).to.equal(
      true,
    );
  });
});

describe("[unit] named compositions nested too deep", () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = await mkdtemp(join(tmpdir(), "dms-named-compositions-"));
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  it("refuses a definition nested 5000 levels deep, and an instance whose props nest its tree past the cap, without overflowing the stack (fails when a deep definition crashes the read or draws)", async () => {
    const nestedOver = (levels: number, leaf: Json): Json =>
      Array.from({ length: levels }).reduce<Json>(
        (child) => ({ component: "DmsVStack", children: [child] }),
        leaf,
      );
    const pill = { component: "DmsStatusPill", props: { label: "Gold" } };
    const stack = '{"component":"DmsVStack","children":[';
    await writeDefinitionText(
      projectRoot,
      `{"tree":${stack.repeat(4999)}${JSON.stringify(pill)}${"]}".repeat(4999)}}`,
    );
    const deep = (await readDefinitions(projectRoot)).get(BANNER);
    await writeDefinition(projectRoot, {
      props: { inner: {} },
      tree: nestedOver(MAX_COMPOSITION_DEPTH - 1, "$props.inner"),
    });
    const atTheCap = await compiled(projectRoot, {
      version: 1,
      pages: [{ id: "home", title: "Home", tree: [instanceOf()] }],
    });
    const past = await compiled(projectRoot, {
      version: 1,
      pages: [
        {
          id: "home",
          title: "Home",
          tree: [instanceOf({ inner: nestedOver(4, pill) })],
        },
      ],
    });

    expect(deep).to.include({ ok: false });
    expect(z.object({ reason: z.string() }).parse(deep).reason).to.match(
      /levels deep/,
    );
    expect(atTheCap.issues).to.deep.equal([]);
    expect(past.issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/tree/0/options/props",
    ]);
  });
});

describe("[unit] named composition props nested too deep", () => {
  it("refuses an instance prop value nested 5000 levels deep at its prop, without overflowing the stack (fails when the props are read recursively before their depth)", () => {
    const deep: unknown = JSON.parse(`${"[".repeat(5000)}1${"]".repeat(5000)}`);

    expect(
      ValidateBlockOptions("Composition", {
        uses: "loyalty-banner",
        props: { inner: deep },
      }),
    ).to.deep.include({ valid: false });
    expect(
      ValidateBlockOptions("Composition", {
        uses: "loyalty-banner",
        props: { inner: deep },
      }),
    )
      .to.have.nested.property("issues[0].pointer")
      .that.equals("/props/inner");
  });
});

describe("[unit] named compositions followed by a watched mockup", () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = await mkdtemp(join(tmpdir(), "dms-named-compositions-"));
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  async function watchShop(accept: (drawn: string[]) => boolean) {
    const mockups = join(projectRoot, "mockups");
    await mkdir(join(mockups, DESK), { recursive: true });
    await writeFile(
      join(mockups, DESK, "spec.json"),
      JSON.stringify(shopSpec()),
    );
    const store = new MockupStore(mockups);
    let resolve: (drawn: string[]) => void = () => {};
    const followed = new Promise<string[]>((settle) => {
      resolve = settle;
    });
    const unsubscribe = await store.subscribe(DESK, (event) => {
      if (event.event !== "state" && event.event !== "patch") return;
      store.state(DESK).then(
        (state) => {
          const drawn = state && drawnOf(state.pages);
          if (drawn && accept(drawn)) resolve(drawn);
        },
        () => undefined,
      );
    });
    await new Promise((settle) => setTimeout(settle, WATCH_START_MS));
    return {
      followed,
      close: () => {
        unsubscribe?.();
        store.close();
      },
    };
  }

  async function writeUntilFollowed(
    write: () => Promise<void>,
    followed: Promise<string[]>,
  ): Promise<{ drawn: string[]; writes: number }> {
    for (let writes = 1; writes <= MAX_WRITES; writes += 1) {
      await write();
      const drawn = await Promise.race([
        followed,
        new Promise<undefined>((settle) =>
          setTimeout(() => settle(undefined), REWRITE_MS),
        ),
      ]);
      if (drawn) return { drawn, writes };
    }
    throw new Error(`no state was sent after ${MAX_WRITES} writes`);
  }

  it("sends a watched mockup's new state once a definition it uses changes, with no write to the mockup (fails when instances follow only a spec write)", async () => {
    await writeDefinition(projectRoot, definitionOf("Loyalty programme"));
    const watched = await watchShop((drawn) =>
      drawn.every((page) => page.includes("DmsMeterBar")),
    );
    try {
      const { drawn, writes } = await writeUntilFollowed(
        () =>
          writeDefinition(projectRoot, definitionOf("Loyalty programme", true)),
        watched.followed,
      );

      if (writes > 1)
        expect(
          loadavg()[0],
          `the first write was not followed, ${writes} writes were`,
        ).to.be.above(HEAVY_LOAD);
      expect(drawn).to.deep.equal([
        'DmsSectionHeader("Loyalty programme") + DmsMeterBar',
        'DmsSectionHeader("Club members") + DmsMeterBar',
      ]);
    } finally {
      watched.close();
    }
  });

  it("draws a definition its watched mockup uses once it is created, though design/ did not exist when the viewer subscribed (fails when only a later spec read arms the watch)", async () => {
    const watched = await watchShop((drawn) =>
      drawn.every((page) => page.startsWith("DmsSectionHeader")),
    );
    try {
      await writeDefinition(projectRoot, definitionOf("Loyalty programme"));

      expect(await watched.followed).to.deep.equal([
        'DmsSectionHeader("Loyalty programme")',
        'DmsSectionHeader("Club members")',
      ]);
    } finally {
      watched.close();
    }
  });
});

describe("[unit] named compositions in the mockup's history", () => {
  const served = serveMockupRoutes(JSON.stringify(shopSpec()));
  let owner: AxiosInstance;
  let projectRoot: string;

  before(() => {
    ({ owner, dir: projectRoot } = served());
  });

  async function drawnAt(seq: number): Promise<string[]> {
    const { data }: { data: unknown } = await owner.get(
      `${MOCKUP_API}/desk/history/${seq}`,
    );
    return drawnOf(
      z.object({ state: z.object({ pages: z.array(z.unknown()) }) }).parse(data)
        .state.pages,
    );
  }

  async function writeMockup(title: string): Promise<number> {
    const mockups = join(projectRoot, "mockups");
    const written = await writeSpec(mockups, DESK, shopSpec(title), {
      by: "ai",
      sealed: true,
    });
    expect(written).to.include({ ok: true });
    return (await readVersions(mockups, DESK)).at(-1)?.seq ?? 0;
  }

  async function definitionSummaries() {
    const { data }: { data: unknown } = await owner.get(COMPONENTS_API);
    return z
      .object({
        versions: z.array(z.object({ seq: z.number(), summary: z.string() })),
      })
      .parse(data).versions;
  }

  it("keeps in each version the definition it drew with and that definition's version, and reads an old version with it after the definition changed (fails when an old version draws today's definition)", async () => {
    await writeDefinition(projectRoot, definitionOf("Loyalty programme"));
    const first = await writeMockup("Shop");
    await writeDefinition(projectRoot, definitionOf("Loyalty programme", true));
    const second = await writeMockup("Shop, edited");

    const kept = await readVersions(join(projectRoot, "mockups"), DESK);
    expect(
      kept
        .filter(({ seq }) => seq === first || seq === second)
        .map(({ uses }) => uses?.[BANNER]?.seq),
    ).to.deep.equal([1, 2]);
    expect(await drawnAt(first)).to.deep.equal([
      'DmsSectionHeader("Loyalty programme")',
      'DmsSectionHeader("Club members")',
    ]);
    expect(await drawnAt(second)).to.deep.equal([
      'DmsSectionHeader("Loyalty programme") + DmsMeterBar',
      'DmsSectionHeader("Club members") + DmsMeterBar',
    ]);
  });

  it("undoes and redoes a definition from its own history, which every instance follows and the mockup's history does not record (fails when undo writes the mockup or restores the wrong version)", async () => {
    const mockupVersions = (
      await readVersions(join(projectRoot, "mockups"), DESK)
    ).length;
    await owner.post(`${COMPONENTS_API}/1/restore`);
    const undone = await readDefinitions(projectRoot);
    await owner.post(`${COMPONENTS_API}/2/restore`);
    const redone = await readDefinitions(projectRoot);

    expect(undone.get(BANNER)).to.deep.include({
      json: definitionOf("Loyalty programme"),
    });
    expect(redone.get(BANNER)).to.deep.include({
      json: definitionOf("Loyalty programme", true),
    });
    expect(
      (await definitionSummaries()).map(({ summary }) => summary),
    ).to.deep.equal([
      "Restored version 2",
      "Restored version 1",
      `Changed ${BANNER}`,
      `Created ${BANNER}`,
    ]);
    expect(
      (await readVersions(join(projectRoot, "mockups"), DESK)).length,
    ).to.equal(mockupVersions);
  });

  it("reads a version with the definition it drew with when a write of the definition followed it within the coalescing window (fails when definition versions are folded or found by date)", async () => {
    await writeDefinition(projectRoot, definitionOf("Before the fold"));
    const between = await writeMockup("Between two edits");
    await writeDefinition(projectRoot, definitionOf("After the fold"));
    await writeMockup("After two edits");

    expect(await drawnAt(between)).to.deep.equal([
      'DmsSectionHeader("Before the fold")',
      'DmsSectionHeader("Club members")',
    ]);
  });

  it(`reads its first version with the definition it drew with after more than ${HISTORY_LIMIT} edits of the definition pruned that definition's version (fails when the copy is not kept or found by date)`, async () => {
    const mockups = join(projectRoot, "mockups");
    const first = (await readVersions(mockups, DESK))[0];
    const edits = HISTORY_LIMIT + 10;
    for (let edit = 0; edit < edits; edit += 1) {
      await writeDefinition(projectRoot, definitionOf(`Edit ${edit}`, true));
      await keepDefinitions(
        projectRoot,
        [BANNER],
        await readDefinitions(projectRoot),
      );
    }

    const definitionVersions = await definitionSummaries();
    expect(definitionVersions).to.have.length(HISTORY_LIMIT);
    expect(definitionVersions.map(({ seq }) => seq)).to.not.include(
      first?.uses?.[BANNER]?.seq,
    );
    expect(await drawnAt(first?.seq ?? 0)).to.deep.equal([
      'DmsSectionHeader("Loyalty programme")',
      'DmsSectionHeader("Club members")',
    ]);
    expect(
      JSON.parse(
        await readFile(
          join(projectRoot, "design", "components", `${BANNER}.json`),
          "utf8",
        ),
      ),
    ).to.deep.equal(definitionOf(`Edit ${edits - 1}`, true));
  });
});
