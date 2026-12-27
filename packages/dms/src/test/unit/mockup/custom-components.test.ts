import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import { z } from "zod";
import {
  compileSpec,
  type JsonObject,
  type MockupSpecPage,
  mockupNameSchema,
  parseSpec,
  sketchFingerprint,
} from "../../../mockup";
import { readDefinition } from "../../../utils/named-compositions";
import {
  createShop,
  destroyShop,
  shopRoot,
} from "../builder/helpers/block-requests";
import type { BlockDraft } from "../../helpers/live-page";
import { planEdited } from "../../helpers/mockup-apply";
import { answer, mockupTool } from "../../helpers/mockup-mcp";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";

const BANNER = "loyalty-banner";
const CONVERT = `${MOCKUP_API}-components`;
const DESK = mockupNameSchema.parse("desk");

const HEADER: JsonObject = {
  component: "DmsSectionHeader",
  props: { title: "$props.title" },
};

const TREE: JsonObject = {
  component: "DmsCardPanel",
  children: [
    HEADER,
    { component: "DmsStatusPill", props: { label: "$props.level" } },
  ],
};

const BANNER_DEFINITION: JsonObject = {
  description: "The customer's loyalty level",
  props: {
    title: { default: "Loyalty", description: "The banner's heading" },
    level: { description: "Gold, Silver or Bronze" },
  },
  tree: TREE,
};

function definitionsOf(definition: JsonObject = BANNER_DEFINITION) {
  return new Map([[BANNER, readDefinition(definition)]]);
}

const HTML = '<div class="banner">Gold member</div>';

function linkedSketch(html = HTML, id = "loyalty"): JsonObject {
  return {
    id,
    type: "sketch",
    options: {
      html,
      component: { name: BANNER, sketch: sketchFingerprint({ html: HTML }) },
    },
  };
}

describe("[unit] builder_catalog lists the project's reusable components", function () {
  this.timeout(60_000);
  const catalog = mockupTool("builder_catalog");
  let directory: string;

  before(async () => {
    await createShop();
    directory = join(shopRoot(), "design", "components");
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, `${BANNER}.json`),
      JSON.stringify(BANNER_DEFINITION),
    );
    await writeFile(
      join(directory, "broken.json"),
      JSON.stringify({ tree: { component: "script" } }),
    );
  });

  after(destroyShop);

  it("names each component in the index with its props, and a file that does not read with why (fails a catalog that lists only block types and DataTypes)", async () => {
    const index = await answer(
      catalog,
      {},
      z.object({ components: z.array(z.record(z.string(), z.unknown())) }),
    );

    expect(index.components[0]).to.deep.include({ name: "broken" });
    expect(index.components[0].invalid).to.be.a("string");
    expect(index.components[1]).to.deep.equal({
      name: BANNER,
      description: "The customer's loyalty level",
      props: ["title", "level"],
    });
  });

  it("answers a component's contract: its props with their defaults, the atoms it draws and the block that places it (fails a contract without props or the instance to write)", async () => {
    const detail = await answer(
      catalog,
      { components: [BANNER, "missing"] },
      z.object({
        components: z.array(z.unknown()),
        unknownComponents: z.array(z.string()),
      }),
    );

    expect(detail.components).to.deep.equal([
      {
        name: BANNER,
        file: `design/components/${BANNER}.json`,
        description: "The customer's loyalty level",
        props: BANNER_DEFINITION.props,
        atoms: ["DmsCardPanel", "DmsSectionHeader", "DmsStatusPill"],
        instance: { type: "Composition", options: { uses: BANNER } },
      },
    ]);
    expect(detail.unknownComponents).to.deep.equal(["missing"]);
  });

  it("reads the files on each call, so an edit shows on the next one (fails a catalog cached at start)", async () => {
    const file = join(directory, "added.json");
    await writeFile(file, JSON.stringify({ tree: INLINE }));
    const index = await answer(
      catalog,
      {},
      z.object({ components: z.array(z.object({ name: z.string() })) }),
    );
    await rm(file);

    expect(index.components.map(({ name }) => name)).to.include("added");
  });
});

describe("[unit] a sketch that became a reusable component", () => {
  function warningsOf(definitions = definitionsOf(), html = HTML) {
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        pages: [{ id: "home", title: "Home", tree: [linkedSketch(html)] }],
      }),
    );
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    const { issues, warnings } = compileSpec(DESK, read.spec, {
      definitions,
    });
    expect(issues).to.deep.equal([]);
    return warnings.filter(({ path }) => path.endsWith("/options/component"));
  }

  it("reads as drawn, with no warning, while the sketch is the one it was made from, and the published spec schema takes the link (fails a link the spec or its JSON Schema refuses)", () => {
    const validate = new Ajv2020({ strict: false }).compile(MOCKUP_SPEC_SCHEMA);
    const spec = {
      version: 1,
      pages: [{ id: "home", title: "Home", tree: [linkedSketch()] }],
    };

    expect(warningsOf()).to.deep.equal([]);
    expect(validate(spec), JSON.stringify(validate.errors)).to.equal(true);
  });

  it("warns at the link when the sketch is edited since, as a drift the component does not follow (fails when an edit goes unnoticed)", () => {
    const warnings = warningsOf(definitionsOf(), "<div>Silver member</div>");

    expect(warnings).to.have.length(1);
    expect(warnings[0].message).to.contain(
      `changed since it became the reusable component "${BANNER}"`,
    );
  });

  it("warns while the component has no definition yet (fails when a link to nothing reads as done)", () => {
    const warnings = warningsOf(new Map());

    expect(warnings).to.have.length(1);
    expect(warnings[0].message).to.contain("does not define yet");
  });

  it("refuses a link whose name is no component name, at the name (fails a name that could leave design/components)", () => {
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        pages: [
          {
            id: "home",
            title: "Home",
            tree: [
              {
                type: "sketch",
                options: {
                  html: HTML,
                  component: {
                    name: "../secrets",
                    sketch: sketchFingerprint({ html: HTML }),
                  },
                },
              },
            ],
          },
        ],
      }),
    );
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    const { issues } = compileSpec(DESK, read.spec, {
      definitions: definitionsOf(),
    });

    expect(issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/tree/0/options/component/name",
    ]);
  });
});

describe("[unit] the fingerprint of a sketch", () => {
  it("is the same in every language the server runs in (fails when the states are sorted by the locale: Czech puts checkout after draft)", () => {
    const module = require.resolve("../../../mockup/sketch-link");
    const states = { checkout: "<p>a</p>", draft: "<p>b</p>" };
    const fingerprintIn = (locale: string) =>
      execFileSync(
        process.execPath,
        [
          "-e",
          `process.stdout.write(require(${JSON.stringify(module)}).sketchFingerprint(${JSON.stringify({ html: HTML, states })}))`,
        ],
        { env: { ...process.env, LC_ALL: locale }, encoding: "utf8" },
      );

    expect(fingerprintIn("cs_CZ.UTF-8")).to.equal(
      sketchFingerprint({ html: HTML, states }),
    );
  });
});

describe("[unit] the build keeps a sketch's link to its reusable component", () => {
  const LIVE: BlockDraft[] = [
    { name: "revenue", type: "KpiCard", config: { title: "Revenue" } },
  ];

  function withSketch(page: MockupSpecPage): void {
    page.tree.push(linkedSketch());
  }

  it("writes a new linked sketch as the Composition using the component, in its place (fails a build that leaves it as a custom-component note)", () => {
    const plan = planEdited(LIVE, withSketch, definitionsOf());

    expect(plan.draft.blocks).to.deep.equal([
      { name: "revenue", preserve: true },
      { name: "loyalty", type: "Composition", config: { uses: BANNER } },
    ]);
    expect(plan.wiring).to.deep.equal([]);
  });

  it("pairs the sketch with the Composition it was built as on the next build, and keeps it even after a sketch edit (fails a build that adds it twice or overwrites the component)", () => {
    const built: BlockDraft[] = [
      ...LIVE,
      { name: "loyalty", type: "Composition", config: { uses: BANNER } },
    ];
    const plan = planEdited(
      built,
      (page) => {
        const sketch = page.tree.find(({ id }) => id === "loyalty");
        const at = sketch ? page.tree.indexOf(sketch) : -1;
        page.tree[at] = linkedSketch("<div>Silver member</div>");
      },
      definitionsOf(),
    );

    expect(plan.draft.blocks).to.deep.equal([
      { name: "revenue", preserve: true },
      { name: "loyalty", preserve: true },
    ]);
  });

  it("leaves a sketch whose component has no definition yet as a custom-component note (fails a build that writes a Composition drawing nothing)", () => {
    const plan = planEdited(LIVE, withSketch);

    expect(plan.draft.blocks).to.deep.equal([
      { name: "revenue", preserve: true },
    ]);
    expect(plan.wiring.map(({ reason }) => reason)).to.deep.equal([
      "custom-component",
    ]);
  });
});

const INLINE: JsonObject = {
  component: "DmsCardPanel",
  children: [{ component: "DmsSectionHeader", props: { title: "Club" } }],
};

const ROUTE_SPEC = JSON.stringify({
  version: 1,
  pages: [{ id: "home", title: "Home", tree: [] }],
});

const answerSchema = z.object({
  node: z.record(z.string(), z.unknown()),
  file: z.string().optional(),
});

describe("[unit] Convert to reusable component: POST /api/mockup-components", () => {
  const served = serveMockupRoutes(ROUTE_SPEC);
  const fileOf = (name: string) =>
    join(served().dir, "design", "components", `${name}.json`);

  it("gives a Composition's own tree to a new definition and answers the node using it (fails a conversion that keeps the tree inline)", async () => {
    const response = await served().owner.post(CONVERT, {
      component: "club-card",
      node: { id: "club", type: "Composition", options: { tree: INLINE } },
    });

    expect(response.status, JSON.stringify(response.data)).to.equal(200);
    expect(answerSchema.parse(response.data)).to.deep.equal({
      node: { id: "club", type: "Composition", options: { uses: "club-card" } },
      file: "design/components/club-card.json",
    });
    expect(
      JSON.parse(await readFile(fileOf("club-card"), "utf8")),
    ).to.deep.equal({ tree: INLINE });
  });

  it("refuses a name another component has, and leaves its file as it was (fails a conversion that overwrites a definition)", async () => {
    const before = await readFile(fileOf("club-card"), "utf8");
    const response = await served().owner.post(CONVERT, {
      component: "club-card",
      node: { type: "Composition", options: { tree: INLINE } },
    });

    expect(response.status).to.equal(409);
    expect(await readFile(fileOf("club-card"), "utf8")).to.equal(before);
  });

  it("links a sketch to the component with the fingerprint of what it draws, and writes no file (fails a link the drift check cannot read)", async () => {
    const response = await served().owner.post(CONVERT, {
      component: BANNER,
      node: { type: "sketch", options: { html: HTML, caption: "Banner" } },
    });

    expect(response.status, JSON.stringify(response.data)).to.equal(200);
    expect(answerSchema.parse(response.data)).to.deep.equal({
      node: {
        type: "sketch",
        options: {
          html: HTML,
          caption: "Banner",
          component: {
            name: BANNER,
            sketch: sketchFingerprint({ html: HTML }),
          },
        },
      },
    });
  });

  it("refuses to write through a design/components that links out of design/, and writes nothing there (fails a conversion that follows the link)", async () => {
    const outside = await mkdtemp(join(tmpdir(), "dms-outside-design-"));
    const components = join(served().dir, "design", "components");
    const kept = `${components}-kept`;
    await rename(components, kept);
    await symlink(outside, components);
    try {
      const response = await served().owner.post(CONVERT, {
        component: "escaped",
        node: { type: "Composition", options: { tree: INLINE } },
      });

      expect(response.status).to.equal(400);
      expect(await readdir(outside)).to.deep.equal([]);
    } finally {
      await rm(components);
      await rename(kept, components);
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("refuses a node that is no custom section, a name outside design/components and a tree out of the atoms' contract (fails a conversion that writes any of them)", async () => {
    const answers = await Promise.all(
      [
        { component: "kpi", node: { type: "KpiCard", options: {} } },
        {
          component: "../escape",
          node: { type: "Composition", options: { tree: INLINE } },
        },
        {
          component: "scripted",
          node: {
            type: "Composition",
            options: { tree: { component: "script" } },
          },
        },
      ].map((body) => served().owner.post(CONVERT, body)),
    );

    expect(answers.map(({ status }) => status)).to.deep.equal([400, 400, 400]);
    for (const name of ["kpi", "scripted"]) {
      const read = await readFile(fileOf(name), "utf8").catch(() => "none");
      expect(read, name).to.equal("none");
    }
  });
});

describe("[unit] Convert to reusable component: the sections it takes, and why it refuses one", () => {
  const served = serveMockupRoutes(ROUTE_SPEC);

  it("converts a section that carries children and a component name, and keeps both on the node it answers (fails when the node schema refuses the keys a spec node has)", async () => {
    const children = [{ type: "KpiCard", options: { label: "Members" } }];
    const answers = await Promise.all(
      [
        {
          component: "framed-club",
          node: {
            type: "Composition",
            componentName: "dms-composition",
            options: { tree: INLINE },
            children,
          },
        },
        {
          component: "framed-banner",
          node: {
            type: "sketch",
            componentName: "dms-sketch",
            options: { html: HTML },
            children,
          },
        },
      ].map((body) => served().owner.post(CONVERT, body)),
    );

    expect(
      answers.map(({ status, data }) => [
        status,
        answerSchema.parse(data).node,
      ]),
    ).to.deep.equal([
      [
        200,
        {
          type: "Composition",
          componentName: "dms-composition",
          options: { uses: "framed-club" },
          children,
        },
      ],
      [
        200,
        {
          type: "sketch",
          componentName: "dms-sketch",
          options: {
            html: HTML,
            component: {
              name: "framed-banner",
              sketch: sketchFingerprint({ html: HTML }),
            },
          },
          children,
        },
      ],
    ]);
  });

  it("answers a refused section with a translatable refusal that carries why (fails when the reason is lost or answered as a raw message)", async () => {
    const response = await served().owner.post(CONVERT, {
      component: "scripted",
      node: { type: "Composition", options: { tree: { component: "script" } } },
    });

    const refusal = z
      .object({
        message: z.literal("$dms.refusals.mockup.convert_invalid"),
        params: z.object({ reason: z.string().min(1) }),
      })
      .parse(response.data);
    expect(response.status).to.equal(400);
    expect(refusal.params.reason).to.include("script");
  });
});
