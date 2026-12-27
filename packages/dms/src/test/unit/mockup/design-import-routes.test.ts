import { existsSync } from "node:fs";
import { expect } from "chai";
import { z } from "zod";
import { IMPORT_BODY_LIMIT, MOCKUP_DESIGN_API } from "../../../mockup";
import {
  createDesignFixture,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { ENGINE_DESIGN } from "../../helpers/design-engine";
import { serveMockupRoutes } from "../../helpers/mockup-routes";

const IMPORT_API = `${MOCKUP_DESIGN_API}/import`;

const SHADCN = `:root {
  --radius: 0.625rem;
  --background: #ffffff;
  --foreground: #0a0a0a;
  --popover: #ffffff;
  --primary: #171717;
  --primary-foreground: #fafafa;
  --secondary: #f5f5f5;
  --muted: #f5f5f5;
  --muted-foreground: #737373;
  --destructive: #e7000b;
  --border: #e5e5e5;
}
.dark {
  --background: #0a0a0a;
  --foreground: #fafafa;
  --primary: #e5e5e5;
  --border: #262626;
}
`;

const RADIUS = {
  ui: { radius: { $type: "dimension", $value: { value: 0.5, unit: "rem" } } },
};

/** Lets axios send and read the bodies of the large-source cases. */
const LARGE = { maxBodyLength: Infinity, maxContentLength: Infinity };

interface Mapped {
  row: string;
  choice: string;
}

function tailwind(text: string, mapping?: Mapped[]) {
  return { format: "tailwind", files: [{ name: "theme.css", text }], mapping };
}

/** A Figma variables file of one mode, holding one text colour. */
function figmaMode(mode: string, hex: string) {
  const components = [1, 3, 5].map(
    (at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255,
  );
  return {
    name: `${mode}.tokens.json`,
    text: JSON.stringify({
      Labels: {
        Primary: {
          $type: "color",
          $value: { colorSpace: "srgb", components, hex },
        },
      },
      $extensions: { "com.figma.modeName": mode },
    }),
  };
}

const importAnswer = z.object({
  ok: z.literal(true),
  data: z.object({
    proposal: z.object({
      vocabulary: z.string().optional(),
      rows: z.array(z.object({ id: z.string() })),
    }),
    warnings: z.array(z.object({ kind: z.string() })),
    document: z.object({
      theme: z.record(z.string(), z.unknown()),
      vision: z.string().optional(),
      tokens: z.object({ base: z.record(z.string(), z.unknown()) }),
    }),
    unwritten: z.array(z.string()),
    compiled: z.object({
      colors: z.record(z.string(), z.string()),
      values: z.object({ light: z.record(z.string(), z.string()) }),
    }),
    targets: z.record(z.string(), z.array(z.string())),
  }),
});

const designVersion = z.object({
  data: z.object({ design: z.object({ version: z.string() }) }),
});

const refusal = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.string() }),
});

/** Serves the mockup routes over the builder's design operations for the enclosing suite, on a fresh project per test. */
function serveDesign() {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, pages: [] }),
    undefined,
    undefined,
    ENGINE_DESIGN,
  );
  beforeEach(() => {
    createDesignFixture();
  });
  afterEach(() => {
    destroyDesignFixture();
  });
  return served;
}

describe("[unit] mockup design import route", function () {
  this.timeout(OP_TIMEOUT);
  const served = serveDesign();

  it("reads a shadcn theme into the design it makes, compiled, and writes nothing", async () => {
    const answer = await served().owner.post(IMPORT_API, tailwind(SHADCN));

    const { data } = importAnswer.parse(answer.data);
    expect(data.proposal.vocabulary).to.equal("shadcn");
    expect(data.compiled.colors.primary).to.equal("primary");
    expect(data.compiled.values.light["--ui-primary"]).to.equal("#171717");
    expect(data.compiled.values.light["--ui-bg"]).to.equal("#ffffff");
    expect(data.targets.fontFamily).to.deep.equal(["font.sans", "font.mono"]);
    expect(existsSync(designPath("theme.json"))).to.equal(false);
  });

  it("keeps the project's brand and vision and replaces its roles and tokens", async () => {
    const { owner } = served();
    const { version } = designVersion.parse(
      (await owner.get(MOCKUP_DESIGN_API)).data,
    ).data.design;
    await owner.patch(MOCKUP_DESIGN_API, {
      action: "Name the brand and round the corners",
      theme: { brand: { name: "Harbor" }, roles: { secondary: "rose" } },
      vision: "Calm and precise.",
      tokens: { base: RADIUS },
      expectedVersion: version,
    });

    const answer = await owner.post(IMPORT_API, tailwind(SHADCN));

    const { document } = importAnswer.parse(answer.data).data;
    expect(document.theme.brand).to.deep.equal({ name: "Harbor" });
    expect(document.vision).to.equal("Calm and precise.");
    expect(document.theme.roles).to.not.have.property("secondary");
    expect(document.tokens.base).to.not.have.nested.property(
      "ui.radius.$value.value",
      0.5,
    );
  });

  it("places a row where the person maps it, and drops a role mapped away", async () => {
    const answer = await served().owner.post(
      IMPORT_API,
      tailwind(SHADCN, [
        { row: "--secondary", choice: "role:secondary" },
        { row: "--primary", choice: "none" },
        { row: "--muted", choice: "token:ui.bg-accented" },
      ]),
    );

    const { data } = importAnswer.parse(answer.data);
    expect(data.document.theme.roles).to.deep.equal({
      secondary: "secondary",
      error: "error",
    });
    expect(data.warnings.map(({ kind }) => kind)).to.include("no-primary");
    expect(data.compiled.values.light["--ui-bg-accented"]).to.equal("#f5f5f5");
  });

  it("gives a role two rows were placed on to the one placed last, whatever their order in the file (fails when the later row of the file wins)", async () => {
    const { owner } = served();
    const primaryOf = async (...rows: string[]) => {
      const answer = await owner.post(
        IMPORT_API,
        tailwind(
          SHADCN,
          rows.map((row) => ({ row, choice: "role:primary" })),
        ),
      );
      return importAnswer.parse(answer.data).data.compiled.values.light[
        "--ui-primary"
      ];
    };

    expect(await primaryOf("--destructive", "--muted-foreground")).to.equal(
      "#737373",
    );
    expect(await primaryOf("--muted-foreground", "--destructive")).to.equal(
      "#e7000b",
    );
    expect(
      await primaryOf("--destructive", "--muted-foreground", "--destructive"),
    ).to.equal("#e7000b");
  });

  it("refuses a mapping of a row the import does not have, or to a place not offered", async () => {
    const { owner } = served();

    const unknownRow = await owner.post(
      IMPORT_API,
      tailwind(SHADCN, [{ row: "--nowhere", choice: "none" }]),
    );
    const unknownPlace = await owner.post(
      IMPORT_API,
      tailwind(SHADCN, [{ row: "--muted", choice: "token:dms.anything" }]),
    );

    const codes = [unknownRow, unknownPlace].map(
      ({ data }) => refusal.parse(data).error.code,
    );
    expect(codes).to.deep.equal(["invalid_config", "invalid_config"]);
  });

  it("says which increased-contrast values it leaves out of design/", async () => {
    const answer = await served().owner.post(IMPORT_API, {
      format: "figma",
      files: [
        figmaMode("Light", "#222222"),
        figmaMode("Light High Contrast", "#000000"),
      ],
    });

    const { data } = importAnswer.parse(answer.data);
    expect(data.unwritten).to.deep.equal(["ui.text"]);
    expect(data.compiled.values.light["--ui-text"]).to.equal("#222222");
  });
});

describe("[unit] mockup design import route limits", function () {
  this.timeout(OP_TIMEOUT);
  const served = serveDesign();

  it("reads a source larger than the default body limit", async () => {
    const padding = `/* ${"x".repeat(3_000_000)} */\n`;

    const answer = await served().owner.post(
      IMPORT_API,
      tailwind(padding + SHADCN),
      LARGE,
    );

    expect(importAnswer.parse(answer.data).data.proposal.vocabulary).to.equal(
      "shadcn",
    );
  });

  it("refuses a caller who is not the owner before reading the body", async () => {
    const member = authorizedClient((await registerUser()).accessToken);

    const answer = await member.post(
      IMPORT_API,
      tailwind("a".repeat(IMPORT_BODY_LIMIT)),
      LARGE,
    );

    expect(answer.status).to.equal(403);
  });

  it("refuses a body nested deeper than the routes read, before parsing it", async () => {
    const deep = `${"[".repeat(5_000)}${"]".repeat(5_000)}`;

    const answer = await served().owner.post(IMPORT_API, deep, {
      headers: { "Content-Type": "application/json" },
    });

    expect(answer.status).to.equal(400);
    expect(JSON.stringify(answer.data)).to.include("nests deeper");
  });

  it("refuses a source over 16,000,000 characters, and two files for one Tailwind theme", async () => {
    const { owner } = served();

    const long = await owner.post(
      IMPORT_API,
      tailwind("a".repeat(16_000_001)),
      LARGE,
    );
    const twoFiles = await owner.post(IMPORT_API, {
      format: "tailwind",
      files: [
        { name: "a.css", text: SHADCN },
        { name: "b.css", text: SHADCN },
      ],
    });

    expect(long.status).to.equal(400);
    expect(JSON.stringify(long.data)).to.include("16,000,000");
    expect(twoFiles.status).to.equal(400);
  });
});
