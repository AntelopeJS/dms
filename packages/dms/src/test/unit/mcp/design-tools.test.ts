import fs from "node:fs";
import path from "node:path";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { ImplementInterface } from "@antelopejs/interface-core";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import * as implementation from "../../../implementations/dms-builder";
import {
  createDesignSystem,
  designSystemNameSchema,
} from "../../../implementations/dms-builder/engine";
import { answerMcpMessage } from "../../../mcp/protocol";
import { MCP_TOOLS } from "../../../mcp/tools";
import { DEFAULT_DESIGN_SYSTEM } from "../../../implementations/dms-builder/engine/design-systems";
import { listDesignVersions } from "../../../mockup";
import { fixtureRoot } from "../../helpers/design-versions";
import { expectOk } from "../builder/harness";
import {
  createDesignFixture,
  designFileNames,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";
import {
  createMockup,
  projectPath,
} from "../builder/helpers/design-systems-harness";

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
    system: z.object({ name: z.string(), platform: z.boolean() }),
    exists: z.boolean(),
    compiled: z.object({
      colors: z.record(z.string(), z.string()),
      colorModes: z.array(z.string()),
      values: z.object({ light: ValuesSchema, dark: ValuesSchema }),
      increasedContrast: z.object({ light: ValuesSchema, dark: ValuesSchema }),
    }),
    document: z
      .object({
        theme: z.object({ colorModes: z.array(z.string()).optional() }),
      })
      .optional(),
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

const KIOSK = designSystemNameSchema.parse("kiosk");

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
    expect(design.compiled.colorModes).to.deep.equal(["light", "dark"]);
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

describe("[unit] the design tools on the color modes", function () {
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

  it("design_update writes theme.colorModes, design_get answers the compiled modes, and null gives back both (fails when the list is dropped on the way to theme.json or the compile)", async () => {
    const written = await callTool("design_update", {
      action: "Make the system dark only",
      theme: { colorModes: ["dark"] },
    });
    expect(written.isError, written.text).to.equal(false);
    const dark = DesignAnswerSchema.parse(
      JSON.parse((await callTool("design_get", {})).text),
    ).data;
    expect(dark.document?.theme.colorModes).to.deep.equal(["dark"]);
    expect(dark.compiled.colorModes).to.deep.equal(["dark"]);
    const cleared = await callTool("design_update", {
      action: "Support both modes again",
      theme: { colorModes: null },
    });
    expect(cleared.isError, cleared.text).to.equal(false);
    const both = DesignAnswerSchema.parse(
      JSON.parse((await callTool("design_get", {})).text),
    ).data;
    expect(both.document?.theme).to.not.have.property("colorModes");
    expect(both.compiled.colorModes).to.deep.equal(["light", "dark"]);
  });

  it("design_update refuses an empty colorModes list and an unknown mode, and writes nothing", async () => {
    for (const colorModes of [[], ["sepia"], ["dark", "dark"]]) {
      const refused = await callTool("design_update", {
        action: "Pick the modes",
        theme: { colorModes },
      });
      expect(refused.isError, JSON.stringify(colorModes)).to.equal(true);
    }
    expect(designFileNames()).to.deep.equal([]);
  });
});

describe("[unit] the design tools on the sidebar and nav choices", function () {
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

  it("design_update writes the active item's style and the sidebar's layout, and the compiled values follow them (fails when a choice is stored but compiles to nothing)", async () => {
    const written = await callTool("design_update", {
      action: "Fill the active item and float the sidebar",
      theme: {
        components: {
          nav: { "*": { active: "solid" } },
          sidebar: { "*": { layout: "floating" } },
        },
      },
    });
    expect(written.isError, written.text).to.equal(false);
    const { changed } = UpdatedAnswerSchema.parse(
      JSON.parse(written.text),
    ).data;
    for (const scheme of [changed.light, changed.dark]) {
      expect(scheme["--dms-nav-active-bg"]).to.match(/^#[\da-f]{6}$/);
      expect(scheme["--dms-nav-active-text"]).to.match(/^#[\da-f]{6}$/);
      expect(scheme["--dms-sidebar-nav-active-bg"]).to.match(/^#[\da-f]{6}$/);
      expect(scheme["--dms-sidebar-frame"]).to.equal("1px");
      expect(scheme["--dms-sidebar-inset"]).to.be.a("string");
    }
    expect(designFileNames()).to.deep.equal(["theme.json"]);
  });

  it("design_update refuses a style the nav does not list, and writes nothing (fails when the choice is stored unchecked)", async () => {
    const refused = await callTool("design_update", {
      action: "Ghost the active item",
      theme: { components: { nav: { "*": { active: "ghost" } } } },
    });
    expect(refused.isError, refused.text).to.equal(true);
    expect(designFileNames()).to.deep.equal([]);
  });
});

describe("[unit] the design tools on the icon well and surface choices", function () {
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

  it("design_update writes the icon wells' corners, the border and the two shadows, and the compiled values follow them (fails when a choice is stored but compiles to nothing)", async () => {
    const written = await callTool("design_update", {
      action: "Square the wells and harden the surfaces",
      theme: {
        components: {
          iconWell: { "*": { corners: "square" } },
          surface: {
            "*": { border: "thick", cardShadow: "hard", controlShadow: "glow" },
          },
        },
      },
    });
    expect(written.isError, written.text).to.equal(false);
    const { changed } = UpdatedAnswerSchema.parse(
      JSON.parse(written.text),
    ).data;
    for (const scheme of [changed.light, changed.dark]) {
      expect(scheme["--dms-icon-well-radius"]).to.equal("0px");
      expect(scheme["--dms-icon-well-radius-sm"]).to.equal("0px");
      expect(scheme["--dms-card-border-width"]).to.equal("calc(1px * 2)");
      expect(scheme["--dms-card-shadow"]).to.match(/^4px 4px 0 0 #[\da-f]{6}$/);
      expect(scheme["--dms-control-shadow"]).to.match(/^0 0 0 1px rgba\(/);
      expect(scheme["--dms-control-shadow-flat"]).to.equal(
        scheme["--dms-control-shadow"],
      );
    }
    expect(designFileNames()).to.deep.equal(["theme.json"]);
  });

  it("design_update lets a shadow token reshape a style, and a card that chose it follows (fails when the token is refused over the formula, or the card keeps the formula's value)", async () => {
    const written = await callTool("design_update", {
      action: "Push the hard shadow to 8 px",
      theme: { components: { surface: { "*": { cardShadow: "hard" } } } },
      tokens: {
        base: {
          dms: {
            "shadow-hard": {
              $type: "shadow",
              $value: {
                color: { colorSpace: "srgb", components: [0, 0, 0] },
                offsetX: { value: 8, unit: "px" },
                offsetY: { value: 8, unit: "px" },
                blur: { value: 0, unit: "px" },
                spread: { value: 0, unit: "px" },
              },
            },
          },
        },
      },
    });
    expect(written.isError, written.text).to.equal(false);
    const { changed } = UpdatedAnswerSchema.parse(
      JSON.parse(written.text),
    ).data;
    for (const scheme of [changed.light, changed.dark]) {
      expect(scheme["--dms-shadow-hard"]).to.equal("8px 8px 0px 0px #000000");
      expect(scheme["--dms-card-shadow"]).to.equal("8px 8px 0px 0px #000000");
    }
  });

  it("design_update refuses a shadow style or a border the surface does not list, and writes nothing (fails when the choice is stored unchecked)", async () => {
    const surfaces: JsonValue[] = [
      { cardShadow: "inset" },
      { border: "double" },
    ];
    for (const surface of surfaces) {
      const refused = await callTool("design_update", {
        action: "Draw an unknown surface",
        theme: { components: { surface: { "*": surface } } },
      });
      expect(refused.isError, refused.text).to.equal(true);
    }
    expect(designFileNames()).to.deep.equal([]);
  });
});

describe("[unit] the design tools on a mockup's design system", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
  });

  beforeEach(() => {
    createDesignFixture();
    expectOk(createDesignSystem(KIOSK), "createDesignSystem");
    createMockup("shop", KIOSK);
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("design_update with a mockup writes the system that mockup uses and design_get with it reads that system; a tool that drops the mockup writes the platform's system and fails it", async () => {
    const written = await callTool("design_update", {
      action: "Try violet buttons in the shop mockup",
      theme: { roles: { primary: "violet" } },
      mockup: "shop",
    });
    expect(written.isError, written.text).to.equal(false);
    expect(designFileNames()).to.deep.equal([]);

    const own = DesignAnswerSchema.parse(
      JSON.parse((await callTool("design_get", { mockup: "shop" })).text),
    ).data;
    const platform = DesignAnswerSchema.parse(
      JSON.parse((await callTool("design_get", {})).text),
    ).data;

    expect(own.compiled.colors.primary).to.equal("violet");
    expect(own.system).to.deep.equal({ name: "kiosk", platform: false });
    expect(platform.compiled.colors.primary).to.not.equal("violet");
    expect(platform.system).to.deep.equal({ name: "default", platform: true });
  });

  it("refuses a mockup nobody has with not_found on both tools, writing nothing", async () => {
    const read = await callTool("design_get", { mockup: "ghost" });
    const written = await callTool("design_update", {
      action: "Try violet",
      theme: { roles: { primary: "violet" } },
      mockup: "ghost",
    });

    for (const answer of [read, written]) {
      expect(answer.isError, answer.text).to.equal(true);
      expect(answer.text).to.contain('"code":"not_found"');
    }
    expect(designFileNames()).to.deep.equal([]);
    expect(fs.existsSync(projectPath(".antelope", "design-history"))).to.equal(
      false,
    );
  });

  it("refuses migrateThemeLayer with a mockup with unsupported, as it moves the theme into the platform's system alone", async () => {
    const refused = await callTool("design_update", {
      action: "Move the theme layer",
      migrateThemeLayer: true,
      mockup: "shop",
    });

    expect(refused.isError, refused.text).to.equal(true);
    expect(refused.text).to.contain('"code":"unsupported"');
    expect(designFileNames()).to.deep.equal([]);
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

  it("records one version by ai in the system a write with a mockup reaches, none for design/, and none for a refused update (fails when the version is kept for the platform's system or a refused update is kept)", async () => {
    expectOk(createDesignSystem(KIOSK), "createDesignSystem");
    createMockup("shop", KIOSK);
    await callTool("design_update", {
      action: "Try violet",
      theme: { roles: { primary: "violet" } },
      mockup: "shop",
    });
    await callTool("design_update", {
      action: "Refused",
      theme: { roles: { tertiary: "teal" } },
      mockup: "shop",
    });

    const versions = await listDesignVersions(fixtureRoot(), KIOSK);

    expect(
      versions.map(({ seq, by, summary }) => ({ seq, by, summary })),
    ).to.deep.equal([
      { seq: 2, by: "ai", summary: "Try violet" },
      { seq: 1, by: "disk", summary: "First recorded state" },
    ]);
    expect(
      fs.existsSync(
        path.join(fixtureRoot(), ".antelope", "design-history", "default"),
      ),
    ).to.equal(false);
  });
});

describe("[unit] the design tools on the chart choices", function () {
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

  it("design_update writes the chart's choices, and the compiled values follow them (fails when a choice is stored but compiles to nothing)", async () => {
    const written = await callTool("design_update", {
      action: "Round the bars, dash the grid and hatch the series",
      theme: {
        components: {
          chart: {
            "*": {
              barRadius: "full",
              grid: "dashed",
              seriesFill: "hatched",
              donutThickness: "thin",
              lineWidth: "thick",
              labelFont: "data",
              legendMarker: "circle",
            },
          },
        },
      },
    });
    expect(written.isError, written.text).to.equal(false);
    const { changed } = UpdatedAnswerSchema.parse(
      JSON.parse(written.text),
    ).data;
    for (const scheme of [changed.light, changed.dark]) {
      expect(scheme["--dms-chart-bar-radius"]).to.equal("calc(infinity * 1px)");
      expect(scheme["--dms-chart-grid-style"]).to.equal("dashed");
      expect(scheme["--dms-chart-series-fill"]).to.equal("hatched");
      expect(scheme["--dms-chart-donut-thickness"]).to.equal("14");
      expect(scheme["--dms-chart-line-width"]).to.equal("3.5px");
      expect(scheme["--dms-chart-marker-radius"]).to.equal(
        "calc(infinity * 1px)",
      );
      expect(scheme["--dms-chart-marker-shape"]).to.equal("circle");
      expect(scheme["--dms-chart-font"]).to.be.a("string");
    }
    expect(changed.light["--dms-chart-secondary-fill-image"]).to.contain(
      "repeating-linear-gradient",
    );
    expect(designFileNames()).to.deep.equal(["theme.json"]);
  });

  it("design_update refuses a chart value the atom does not list and a scope other than *, and writes nothing (fails when either is stored unchecked)", async () => {
    const values: JsonValue[] = [
      { chart: { "*": { grid: "dotted" } } },
      { chart: { "*": { barRadius: "huge" } } },
      { chart: { primary: { grid: "none" } } },
    ];
    for (const components of values) {
      const refused = await callTool("design_update", {
        action: "Restyle the charts",
        theme: { components },
      });
      expect(refused.isError, JSON.stringify(components)).to.equal(true);
    }
    expect(designFileNames()).to.deep.equal([]);
  });
});
