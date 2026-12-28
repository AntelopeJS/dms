import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import { z } from "zod";
import { answerMcpMessage } from "../../../mcp/protocol";
import { MCP_TOOLS } from "../../../mcp/tools";
import {
  compileSpec,
  type JsonObject,
  type MockupNode,
  type MockupSpecPage,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { readDefinition } from "../../../utils/named-compositions";
import type { BlockDraft } from "../../helpers/live-page";
import { planEdited } from "../../helpers/mockup-apply";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";
import { recordProjectPath } from "../../../config";

const DESK = mockupNameSchema.parse("desk");
const BANNER = "loyalty-banner";
const BUILT_BY = { component: "ShopLoyaltyBanner" };

const TREE: JsonObject = {
  component: "DmsCardPanel",
  children: [{ component: "DmsSectionHeader", props: { title: "Loyalty" } }],
};

const definitions = new Map([[BANNER, readDefinition({ tree: TREE })]]);

function compiledTree(...tree: JsonObject[]) {
  const read = parseSpec(
    JSON.stringify({
      version: 1,
      pages: [
        {
          id: "customers",
          title: "Customers",
          description: "Every customer, with their loyalty tier.",
          tree,
        },
      ],
    }),
  );
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const compiled = compileSpec(DESK, read.spec, { definitions });
  return { ...compiled, tree: compiled.pages[0].tree };
}

describe("[unit] a mockup Composition linked to the custom component that builds it", () => {
  it("draws a Composition that uses a named composition with its other options kept, the link included (fails a compile that replaces the options with the drawn tree)", () => {
    const { tree, issues, warnings } = compiledTree({
      id: "loyalty",
      type: "Composition",
      options: { uses: BANNER, builtBy: BUILT_BY },
    });

    expect(issues).to.deep.equal([]);
    expect(warnings).to.deep.equal([]);
    expect(tree[0].options).to.deep.equal({ tree: TREE, builtBy: BUILT_BY });
  });

  it("keeps the link on a Composition drawing its own tree, with no unknown-option warning, and the published spec schema takes it (fails a link the compile or the JSON Schema refuses)", () => {
    const node = {
      id: "loyalty",
      type: "Composition",
      options: { tree: TREE, builtBy: BUILT_BY },
    };
    const { tree, issues, warnings } = compiledTree(node);
    const validate = new Ajv2020({ strict: false }).compile(MOCKUP_SPEC_SCHEMA);
    const spec = {
      version: 1,
      pages: [
        {
          id: "customers",
          title: "Customers",
          description: "Every customer, with their loyalty tier.",
          tree: [node],
        },
      ],
    };

    expect(issues).to.deep.equal([]);
    expect(warnings).to.deep.equal([]);
    expect(tree[0].options?.builtBy).to.deep.equal(BUILT_BY);
    expect(validate(spec), JSON.stringify(validate.errors)).to.equal(true);
  });

  it("refuses a link that names no component, at the link (fails a link the page could never draw)", () => {
    const { issues } = compiledTree(
      {
        type: "Composition",
        options: { tree: TREE, builtBy: { component: "<script>" } },
      },
      { type: "Composition", options: { tree: TREE, builtBy: "Banner" } },
    );

    expect(issues.map(({ path }) => path)).to.deep.equal([
      "/pages/0/tree/0/options/builtBy/component",
      "/pages/0/tree/1/options/builtBy",
    ]);
  });
});

describe("[unit] the build keeps a Composition's link to the custom component that builds it", () => {
  const LIVE: BlockDraft[] = [
    { name: "revenue", type: "KpiCard", config: { title: "Revenue" } },
  ];

  const linkedAs =
    (named: Pick<MockupNode, "type" | "componentName">) =>
    (page: MockupSpecPage): void => {
      const node = {
        id: "loyalty",
        ...named,
        options: { tree: TREE, builtBy: BUILT_BY },
      };
      const at = page.tree.findIndex(({ id }) => id === "loyalty");
      if (at >= 0) page.tree[at] = node;
      else page.tree.push(node);
    };
  const linked = linkedAs({ type: "Composition" });

  it("keeps the live custom block the linked Composition stands for, with no note (fails a build that asks to replace the component with a block)", () => {
    const plan = planEdited(
      [...LIVE, { name: "loyalty", type: null, editable: false }],
      linked,
    );

    expect(plan.draft.blocks).to.deep.equal([
      { name: "revenue", preserve: true },
      { name: "loyalty", preserve: true },
    ]);
    expect(plan.wiring).to.deep.equal([]);
  });

  it("writes no Composition for a linked node no live block stands for, and notes the component to place (fails a build that draws the mockup's figures on the page)", () => {
    const plan = planEdited(LIVE, linked);

    expect(plan.draft.blocks).to.deep.equal([
      { name: "revenue", preserve: true },
    ]);
    expect(plan.wiring.map(({ reason }) => reason)).to.deep.equal(["built-by"]);
  });

  it("reads the link of a Composition named by its component (fails when a Composition is known by its type alone, so the build notes an unknown block)", () => {
    const named = linkedAs({ componentName: "dms-composition" });
    const placed = planEdited(
      [...LIVE, { name: "loyalty", type: null, editable: false }],
      named,
    );
    const missing = planEdited(LIVE, named);

    expect(placed.draft.blocks[1]).to.deep.equal({
      name: "loyalty",
      preserve: true,
    });
    expect(placed.wiring).to.deep.equal([]);
    expect(missing.wiring.map(({ reason }) => reason)).to.deep.equal([
      "built-by",
    ]);
  });
});

const TOOL = "mockup_link_component";
const MOCKUP = "link-desk";

const SPEC = {
  version: 1,
  pages: [
    {
      id: "customers",
      title: "Customers",
      tree: [
        { id: "loyalty", type: "Composition", options: { uses: BANNER } },
        { id: "revenue", type: "KpiCard", options: { title: "Revenue" } },
      ],
    },
  ],
};

const CallAnswerSchema = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })).min(1),
    isError: z.boolean().optional(),
  }),
});

async function link(args: JsonValue) {
  const reply = await answerMcpMessage(
    { access: "safe", tools: MCP_TOOLS },
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: TOOL, arguments: args },
    },
    "test-session",
  );
  const { content, isError } = CallAnswerSchema.parse(reply).result;
  return { text: content[0].text, isError: isError === true };
}

describe("[unit] mockup_link_component, in Safe mode", () => {
  let root = "";
  const specPath = () => join(root, "mockups", MOCKUP, "spec.json");
  const nodes = async () =>
    z
      .object({
        pages: z.array(
          z.object({ tree: z.array(z.record(z.string(), z.unknown())) }),
        ),
      })
      .parse(JSON.parse(await readFile(specPath(), "utf8"))).pages[0].tree;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-mcp-link-"));
    await mkdir(join(root, "mockups", MOCKUP), { recursive: true });
    await mkdir(join(root, "design", "components"), { recursive: true });
    await writeFile(
      join(root, "design", "components", `${BANNER}.json`),
      JSON.stringify({ tree: TREE }),
    );
    await writeFile(specPath(), JSON.stringify(SPEC));
    recordProjectPath(root);
  });

  afterEach(async () => {
    recordProjectPath(undefined);
    await rm(root, { recursive: true, force: true });
  });

  it("links a Composition to a component and unlinks it, keeping its other options (fails a tool Safe mode does not serve, or one that drops uses)", async () => {
    const linkedAnswer = await link({
      mockup: MOCKUP,
      path: "/pages/0/tree/0",
      component: BUILT_BY.component,
    });

    expect(linkedAnswer.isError, linkedAnswer.text).to.equal(false);
    expect((await nodes())[0].options).to.deep.equal({
      uses: BANNER,
      builtBy: BUILT_BY,
    });

    const unlinked = await link({
      mockup: MOCKUP,
      path: "/pages/0/tree/0",
      component: null,
    });

    expect(unlinked.isError, unlinked.text).to.equal(false);
    expect((await nodes())[0].options).to.deep.equal({ uses: BANNER });
  });

  it("refuses a node that is no Composition and a name no component has, and writes nothing (fails a link on a block the builder writes itself)", async () => {
    const block = await link({
      mockup: MOCKUP,
      path: "/pages/0/tree/1",
      component: BUILT_BY.component,
    });
    const badName = await link({
      mockup: MOCKUP,
      path: "/pages/0/tree/0",
      component: "../Banner",
    });

    expect(block.isError).to.equal(true);
    expect(block.text).to.contain("no Composition");
    expect(badName.isError).to.equal(true);
    expect(await nodes()).to.deep.equal(SPEC.pages[0].tree);
  });
});
