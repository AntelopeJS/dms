import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { z } from "zod";
import { answerMcpMessage } from "../../../mcp/protocol";
import { MCP_TOOLS } from "../../../mcp/tools";
import { sketchFingerprint } from "../../../mockup";
import { recordProjectPath } from "../../../config";
import { itOnPosix } from "../../helpers/posix";

const TOOL = "mockup_convert_to_component";
const MOCKUP = "convert-desk";

const INLINE = {
  component: "DmsCardPanel",
  children: [{ component: "DmsSectionHeader", props: { title: "Loyalty" } }],
};
const HTML = '<div class="banner">Gold member</div>';

const SPEC = {
  version: 1,
  pages: [
    {
      id: "customers",
      title: "Customers",
      tree: [
        { id: "loyalty", type: "Composition", options: { tree: INLINE } },
        { id: "promo", type: "sketch", options: { html: HTML } },
        { id: "revenue", type: "KpiCard", options: { title: "Revenue" } },
        {
          id: "perks",
          componentName: "dms-composition",
          options: { tree: INLINE, builtBy: { component: "LoyaltyPerks" } },
        },
      ],
    },
    { id: "dashboard", title: "Dashboard", tree: [] },
  ],
};

const CallAnswerSchema = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })).min(1),
    isError: z.boolean().optional(),
  }),
});

const ConvertedSchema = z.object({
  ok: z.boolean(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })),
  component: z.string().optional(),
  file: z.string().optional(),
  node: z.record(z.string(), z.unknown()).optional(),
});

async function convert(args: JsonValue) {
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

/** A project folder with the mockup `MOCKUP`, the project folder of each test. */
function useProject() {
  let root = "";

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-mcp-convert-"));
    await mkdir(join(root, "mockups", MOCKUP), { recursive: true });
    await writeFile(specPathIn(root), JSON.stringify(SPEC));
    recordProjectPath(root);
  });

  afterEach(async () => {
    recordProjectPath(undefined);
    await rm(root, { recursive: true, force: true });
  });

  return () => root;
}

function specPathIn(root: string): string {
  return join(root, "mockups", MOCKUP, "spec.json");
}

function definitionPathIn(root: string, name: string): string {
  return join(root, "design", "components", `${name}.json`);
}

async function specIn(root: string) {
  return z
    .object({ pages: z.array(z.object({ tree: z.array(z.unknown()) })) })
    .parse(JSON.parse(await readFile(specPathIn(root), "utf8")));
}

describe("[unit] mockup_convert_to_component, in Safe mode: what it converts", () => {
  const project = useProject();
  const definitionPath = (name: string) => definitionPathIn(project(), name);
  const spec = () => specIn(project());

  it("is served in Safe mode (fails a tool Safe mode hides, as in the replay that asked for Code mode)", async () => {
    const reply = await answerMcpMessage(
      { access: "safe", tools: MCP_TOOLS },
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      undefined,
    );
    const names = z
      .object({
        result: z.object({ tools: z.array(z.object({ name: z.string() })) }),
      })
      .parse(reply)
      .result.tools.map(({ name }) => name);

    expect(names).to.include(TOOL);
  });

  it("moves an inline Composition's tree to a definition, writes the node using it, and another page can use it (fails a conversion the spec does not keep)", async () => {
    const { text, isError } = await convert({
      mockup: MOCKUP,
      path: "/pages/0/tree/0",
      name: "loyalty-banner",
    });
    const answer = ConvertedSchema.parse(JSON.parse(text));

    expect(isError, text).to.equal(false);
    expect(answer).to.deep.include({
      ok: true,
      component: "loyalty-banner",
      file: "design/components/loyalty-banner.json",
    });
    expect(
      JSON.parse(await readFile(definitionPath("loyalty-banner"), "utf8")),
    ).to.deep.equal({ tree: INLINE });
    expect((await spec()).pages[0].tree[0]).to.deep.equal({
      id: "loyalty",
      type: "Composition",
      options: { uses: "loyalty-banner" },
    });
  });

  it("keeps the link to the component that builds the section, one written by its component name too (fails a conversion that drops builtBy, or knows a Composition by its type alone)", async () => {
    const { text, isError } = await convert({
      mockup: MOCKUP,
      path: "/pages/0/tree/3",
      name: "loyalty-perks",
    });

    expect(isError, text).to.equal(false);
    expect((await spec()).pages[0].tree[3]).to.deep.equal({
      id: "perks",
      componentName: "dms-composition",
      options: {
        uses: "loyalty-perks",
        builtBy: { component: "LoyaltyPerks" },
      },
    });
  });

  it("links a sketch zone to the component with the fingerprint of what it draws, and writes no file (fails a link the drift check cannot read)", async () => {
    const { text, isError } = await convert({
      mockup: MOCKUP,
      path: "/pages/0/tree/1",
      name: "spring-promo",
    });

    expect(isError, text).to.equal(false);
    expect((await spec()).pages[0].tree[1]).to.deep.equal({
      id: "promo",
      type: "sketch",
      options: {
        html: HTML,
        component: {
          name: "spring-promo",
          sketch: sketchFingerprint({ html: HTML }),
        },
      },
    });
    expect(await readdir(project())).to.not.include("design");
  });
});

describe("[unit] mockup_convert_to_component, in Safe mode: what it refuses", () => {
  const project = useProject();
  const specPath = () => specPathIn(project());
  const definitionPath = (name: string) => definitionPathIn(project(), name);

  itOnPosix(
    "removes the definition it created when the spec write throws, as on a read-only mockup folder (fails a cleanup that runs only on a refused write)",
    async () => {
      const folder = join(project(), "mockups", MOCKUP);
      await chmod(folder, 0o500);
      try {
        const { isError } = await convert({
          mockup: MOCKUP,
          path: "/pages/0/tree/0",
          name: "unwritable",
        });
        const left = await readFile(definitionPath("unwritable"), "utf8").then(
          () => "present",
          () => "absent",
        );

        expect(isError).to.equal(true);
        expect(left).to.equal("absent");
      } finally {
        await chmod(folder, 0o700);
      }
    },
  );

  it("refuses a pointer segment with a leading zero, which RFC 6901 does not read as an index (fails a /tree/00 that converts /tree/0)", async () => {
    const before = await readFile(specPath(), "utf8");
    const { isError } = await convert({
      mockup: MOCKUP,
      path: "/pages/0/tree/00",
      name: "leading-zero",
    });

    expect(isError).to.equal(true);
    expect(await readFile(specPath(), "utf8")).to.equal(before);
  });

  it("refuses a taken name and leaves the definition and the spec as they were (fails a conversion that overwrites)", async () => {
    await mkdir(join(project(), "design", "components"), { recursive: true });
    await writeFile(definitionPath("loyalty-banner"), '{"tree":"kept"}');
    const before = await readFile(specPath(), "utf8");
    const { text, isError } = await convert({
      mockup: MOCKUP,
      path: "/pages/0/tree/0",
      name: "loyalty-banner",
    });

    expect(isError, text).to.equal(true);
    expect(text).to.contain("already");
    expect(await readFile(definitionPath("loyalty-banner"), "utf8")).to.equal(
      '{"tree":"kept"}',
    );
    expect(await readFile(specPath(), "utf8")).to.equal(before);
  });

  it("refuses a node that is no custom section, a path that names no node and a name outside design/components (fails a conversion that writes any of them)", async () => {
    const before = await readFile(specPath(), "utf8");
    const answers = await Promise.all(
      [
        { mockup: MOCKUP, path: "/pages/0/tree/2", name: "kpi" },
        { mockup: MOCKUP, path: "/pages/0/tree/9", name: "nothing" },
        { mockup: MOCKUP, path: "/pages/0/title", name: "title" },
        { mockup: MOCKUP, path: "/pages/0/tree/0", name: "../escape" },
      ].map(convert),
    );

    expect(answers.map(({ isError }) => isError)).to.deep.equal([
      true,
      true,
      true,
      true,
    ]);
    expect(await readFile(specPath(), "utf8")).to.equal(before);
    expect(await readdir(project())).to.not.include("design");
  });

  it("refuses to write through a design/components linked out of design/ (fails a conversion that follows the link)", async () => {
    const outside = await mkdtemp(join(tmpdir(), "dms-mcp-outside-"));
    await mkdir(join(project(), "design"), { recursive: true });
    await symlink(outside, join(project(), "design", "components"));
    try {
      const { text, isError } = await convert({
        mockup: MOCKUP,
        path: "/pages/0/tree/0",
        name: "escaped",
      });

      expect(isError, text).to.equal(true);
      expect(await readdir(outside)).to.deep.equal([]);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("removes the definition it created when the spec write is refused (fails a conversion that leaves an orphan file)", async () => {
    await writeFile(
      specPath(),
      JSON.stringify({
        ...SPEC,
        pages: [
          {
            ...SPEC.pages[0],
            tree: [
              ...SPEC.pages[0].tree,
              { type: "Composition", options: { uses: "missing-one" } },
            ],
          },
        ],
      }),
    );
    const { text } = await convert({
      mockup: MOCKUP,
      path: "/pages/0/tree/0",
      name: "orphan-check",
    });
    const left = await readFile(definitionPath("orphan-check"), "utf8").then(
      () => "present",
      () => "absent",
    );

    expect(ConvertedSchema.parse(JSON.parse(text)).ok).to.equal(false);
    expect(left).to.equal("absent");
  });
});
