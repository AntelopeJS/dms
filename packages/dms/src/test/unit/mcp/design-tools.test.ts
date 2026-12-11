import fs from "node:fs";
import path from "node:path";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { ImplementInterface } from "@antelopejs/interface-core";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import * as implementation from "../../../implementations/dms-builder";
import { answerMcpMessage } from "../../../mcp/protocol";
import { MCP_TOOLS } from "../../../mcp/tools";
import { DEFAULT_DESIGN_SYSTEM } from "../../../implementations/dms-builder/engine/design-systems";
import { listDesignVersions } from "../../../mockup/design-history";
import { fixtureRoot } from "../../helpers/design-versions";
import {
  createDesignFixture,
  designFileNames,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";

const ToolAnswerSchema = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })),
    isError: z.boolean().optional(),
  }),
});

const ValuesSchema = z.record(z.string(), z.string());

const DesignAnswerSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    exists: z.boolean(),
    compiled: z.object({
      colors: z.record(z.string(), z.string()),
      values: z.object({ light: ValuesSchema, dark: ValuesSchema }),
      increasedContrast: z.object({ light: ValuesSchema, dark: ValuesSchema }),
    }),
    version: z.string(),
  }),
});

const UpdatedAnswerSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    version: z.string(),
    colors: z.record(z.string(), z.string()),
    changed: z.object({
      light: z.record(z.string(), z.string().nullable()),
      dark: z.record(z.string(), z.string().nullable()),
    }),
  }),
});

const REM_HALF = { $type: "dimension", $value: { value: 0.5, unit: "rem" } };

async function callTool(
  name: string,
  args: JsonValue,
): Promise<{ text: string; isError: boolean }> {
  const reply = await answerMcpMessage(
    { access: "safe", tools: MCP_TOOLS },
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    },
    "design-tools",
  );
  const { content, isError } = ToolAnswerSchema.parse(reply).result;
  return { text: content[0]?.text ?? "", isError: isError === true };
}

describe("[unit] the design tools through the MCP server under safe access", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
  });

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("design_get reads a project without design/ as the DMS default, and answers the values it is asked for alone, at either contrast", async () => {
    const bare = await callTool("design_get", {});
    expect(bare.isError, bare.text).to.equal(false);
    const design = DesignAnswerSchema.parse(JSON.parse(bare.text)).data;
    expect(design.exists).to.equal(false);
    expect(design.compiled.colors.primary).to.equal("dms");
    expect(design.compiled.values).to.deep.equal({ light: {}, dark: {} });
    expect(design.compiled.increasedContrast).to.deep.equal({
      light: {},
      dark: {},
    });
    const asked = await callTool("design_get", {
      variables: ["--ui-bg", "--ui-text-*"],
    });
    const { values, increasedContrast } = DesignAnswerSchema.parse(
      JSON.parse(asked.text),
    ).data.compiled;
    expect(values.light["--ui-bg"]).to.equal("#ffffff");
    expect(Object.keys(increasedContrast.dark)).to.include("--ui-bg");
    expect(values.dark["--ui-bg"]).to.equal("#10151a");
    expect(
      Object.keys(values.light).every(
        (variable) =>
          variable === "--ui-bg" || variable.startsWith("--ui-text-"),
      ),
    ).to.equal(true);
    expect(Object.keys(values.light)).to.include("--ui-text-muted");
  });

  it("design_update writes design/ and answers the compiled values it changed, which design_get then reads", async () => {
    const written = await callTool("design_update", {
      action: "Round the corners more",
      theme: { roles: { primary: "violet" } },
      tokens: { light: { ui: { radius: REM_HALF } } },
    });
    expect(written.isError, written.text).to.equal(false);
    const updated = UpdatedAnswerSchema.parse(JSON.parse(written.text)).data;
    expect(updated.colors.primary).to.equal("violet");
    expect(updated.changed.light).to.include({
      "--ui-radius": "0.5rem",
      "--ui-color-primary-500": "#8e51ff",
      "--ui-primary": "#5d0ec0",
    });
    expect(updated.changed.light).to.not.have.property("--ui-bg");
    expect(designFileNames()).to.deep.equal(["theme.json", "tokens"]);
    const read = await callTool("design_get", { variables: ["--ui-radius"] });
    const design = DesignAnswerSchema.parse(JSON.parse(read.text)).data;
    expect(design.version).to.equal(updated.version);
    expect(design.compiled.values.light).to.deep.equal({
      "--ui-radius": "0.5rem",
    });
  });

  it("design_update refuses a $hidden value sent back, and writes nothing", async () => {
    const refused = await callTool("design_update", {
      action: "Use the client's colour",
      tokens: { base: { ui: { bg: { $hidden: 1 } } } },
    });
    expect(refused.isError).to.equal(true);
    expect(designFileNames()).to.deep.equal([]);
  });

  it("design_update refuses a theme key outside the patch rather than dropping it, and writes nothing", async () => {
    const themes: JsonValue[] = [
      { resolver: "../../package.json" },
      { roles: { tertiary: "teal" } },
      { brand: { logo: { banner: { light: "brand/x.svg" } } } },
    ];
    for (const theme of themes) {
      const refused = await callTool("design_update", {
        action: "Point the tokens elsewhere",
        theme,
      });
      expect(refused.isError, JSON.stringify(theme)).to.equal(true);
    }
    expect(designFileNames()).to.deep.equal([]);
  });

  it("design_update answers stale for an expectedVersion older than the files", async () => {
    const read = await callTool("design_get", {});
    const { version } = DesignAnswerSchema.parse(JSON.parse(read.text)).data;
    await callTool("design_update", {
      action: "Use violet",
      theme: { roles: { primary: "violet" } },
    });
    const stale = await callTool("design_update", {
      action: "Use teal",
      theme: { roles: { primary: "teal" } },
      expectedVersion: version,
    });
    expect(stale.isError).to.equal(true);
    expect(stale.text).to.contain('"code":"stale"');
  });
});

describe("[unit] the design tools on a mockup's draft", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
  });

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("design_update with a mockup writes its draft, design_get with it reads the draft, and applyDraft moves it to design/; a tool that drops the mockup writes design/ and fails it", async () => {
    const mockup = path.join(path.dirname(designPath("")), "mockups", "shop");
    fs.mkdirSync(mockup, { recursive: true });
    fs.writeFileSync(path.join(mockup, "spec.json"), "{}");

    const drafted = await callTool("design_update", {
      action: "Try violet buttons in the shop mockup",
      theme: { roles: { primary: "violet" } },
      mockup: "shop",
    });
    expect(drafted.isError, drafted.text).to.equal(false);
    expect(designFileNames()).to.deep.equal([]);
    const read = await callTool("design_get", { mockup: "shop" });
    const draft = DesignAnswerSchema.parse(JSON.parse(read.text)).data;
    expect(draft.compiled.colors.primary).to.equal("violet");

    const mixed = await callTool("design_update", {
      action: "Build the shop mockup",
      mockup: "shop",
      applyDraft: true,
      theme: { roles: { info: "sky" } },
    });
    expect(mixed.isError, mixed.text).to.equal(true);
    expect(designFileNames()).to.deep.equal([]);

    const both = await callTool("design_update", {
      action: "Build the shop mockup",
      mockup: "shop",
      applyDraft: true,
      discardDraft: true,
    });
    expect(both.isError, both.text).to.equal(true);
    expect(both.text).to.contain("invalid_config");
    expect(designFileNames()).to.deep.equal([]);

    const applied = await callTool("design_update", {
      action: "Build the shop mockup",
      mockup: "shop",
      applyDraft: true,
    });
    expect(applied.isError, applied.text).to.equal(false);
    expect(designFileNames()).to.deep.equal(["theme.json"]);
    expect(fs.existsSync(path.join(mockup, "design-draft"))).to.equal(false);
  });

  it("refuses `keep` on a call that does not apply the draft, and writes nothing (fails when a discard or an update drops the sides it was given)", async () => {
    const mockup = path.join(path.dirname(designPath("")), "mockups", "shop");
    fs.mkdirSync(mockup, { recursive: true });
    fs.writeFileSync(path.join(mockup, "spec.json"), "{}");
    await callTool("design_update", {
      action: "Try violet buttons in the shop mockup",
      theme: { roles: { primary: "violet" } },
      mockup: "shop",
    });
    const keep = { "/theme/roles/primary": "project" };

    const calls: { [key: string]: JsonValue }[] = [
      { mockup: "shop", discardDraft: true, keep },
      { mockup: "shop", theme: { roles: { info: "sky" } }, keep },
      { theme: { roles: { info: "sky" } }, keep },
    ];
    for (const call of calls) {
      const refused = await callTool("design_update", {
        action: "Settle the shop mockup",
        ...call,
      });
      expect(refused.isError, JSON.stringify(call)).to.equal(true);
      expect(refused.text).to.contain("invalid_config");
      expect(refused.text).to.contain("/keep");
    }
    expect(designFileNames()).to.deep.equal([]);
    const read = await callTool("design_get", { mockup: "shop" });
    const draft = DesignAnswerSchema.parse(JSON.parse(read.text)).data;
    expect(draft.compiled.colors.primary).to.equal("violet");
    expect(draft.compiled.colors.info).to.not.equal("sky");
  });
});

describe("[unit] the versions design_update keeps of the design system", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
  });

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("records an update of design/ as a version by ai with the action as its summary, after the state it replaced", async () => {
    await callTool("design_update", {
      action: "Use violet buttons",
      theme: { roles: { primary: "violet" } },
    });

    const versions = await listDesignVersions(
      fixtureRoot(),
      DEFAULT_DESIGN_SYSTEM,
    );

    expect(
      versions.map(({ seq, by, summary }) => ({ seq, by, summary })),
    ).to.deep.equal([
      { seq: 2, by: "ai", summary: "Use violet buttons" },
      { seq: 1, by: "disk", summary: "First recorded state" },
    ]);
  });

  it("records no version for a draft write, an apply, a discard or a refused update", async () => {
    const mockup = path.join(path.dirname(designPath("")), "mockups", "shop");
    fs.mkdirSync(mockup, { recursive: true });
    fs.writeFileSync(path.join(mockup, "spec.json"), "{}");
    await callTool("design_update", {
      action: "Try violet",
      theme: { roles: { primary: "violet" } },
      mockup: "shop",
    });
    await callTool("design_update", {
      action: "Build it",
      mockup: "shop",
      applyDraft: true,
    });
    await callTool("design_update", {
      action: "Try teal",
      theme: { roles: { primary: "teal" } },
      mockup: "shop",
    });
    await callTool("design_update", {
      action: "Discard it",
      mockup: "shop",
      discardDraft: true,
    });
    await callTool("design_update", {
      action: "Refused",
      theme: { roles: { tertiary: "teal" } },
    });

    expect(
      fs.existsSync(path.join(fixtureRoot(), ".antelope", "design-history")),
    ).to.equal(false);
  });
});
