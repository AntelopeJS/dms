import { existsSync } from "node:fs";
import { importDtcg } from "@antelopejs/dms-design";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { getBuilderConfig, setBuilderConfig } from "../../../config";
import { MOCKUP_DESIGN_API } from "../../../mockup";
import {
  createDesignFixture,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignFile,
  writeDesignFile,
} from "../builder/helpers/design-harness";
import { ENGINE_DESIGN } from "../../helpers/design-engine";
import { serveMockupRoutes } from "../../helpers/mockup-routes";

const RADIUS = {
  ui: {
    radius: { $type: "dimension", $value: { value: 0.5, unit: "rem" } },
  },
};

const badRequest = z.object({ message: z.string() });

function nestedBody(levels: number): string {
  return `{"action":"Nest","tokens":{"base":${'{"a":'.repeat(levels)}1${"}".repeat(levels)}}}`;
}

const PREVIEW = `${MOCKUP_DESIGN_API}/preview`;
const RESOLVER = "tokens/design.resolver.json";
const INCREASED = "tokens/contrast-increased.tokens.json";

function sendNested(client: AxiosInstance, method: string, url: string) {
  return client.request({
    method,
    url,
    data: nestedBody(100_000),
    headers: { "content-type": "application/json" },
  });
}

async function withBuilderDisabled<T>(run: () => Promise<T>): Promise<T> {
  const builder = getBuilderConfig();
  setBuilderConfig({ ...builder, enabled: false });
  try {
    return await run();
  } finally {
    setBuilderConfig(builder);
  }
}

const designAnswer = z.object({
  ok: z.literal(true),
  data: z.object({
    design: z.object({ exists: z.boolean(), version: z.string() }),
    publicVariables: z.array(z.object({ name: z.string() })),
    hostedFonts: z.array(z.string()),
  }),
});

const previewAnswer = z.object({
  ok: z.literal(true),
  data: z.object({
    values: z.object({
      light: z.record(z.string(), z.string()),
      dark: z.record(z.string(), z.string()),
    }),
  }),
});

const documentSchema = z.object({
  theme: z.record(z.string(), z.json()),
  vision: z.string().optional(),
  tokens: z.object({
    base: z.record(z.string(), z.json()),
    light: z.record(z.string(), z.json()),
    dark: z.record(z.string(), z.json()),
  }),
});

const previewedDocument = z.object({
  data: z.object({
    document: documentSchema,
    values: z.object({ light: z.record(z.string(), z.string()) }),
  }),
});

const previewedModes = z.object({
  data: z.object({ colorModes: z.array(z.enum(["light", "dark"])) }),
});

const readDocument = z.object({
  data: z.object({ design: z.object({ document: documentSchema }) }),
});

const seededTheme = z.object({
  data: z.object({
    design: z.object({
      document: z.object({
        theme: z.object({
          $extensions: z.object({
            "com.antelopejs.dms": z.object({ seeds: z.unknown() }),
          }),
        }),
      }),
    }),
  }),
});

const refusal = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.string() }),
});

const exportAnswer = z.object({
  ok: z.literal(true),
  data: z.object({ dtcg: z.string().optional(), markdown: z.string() }),
});

const paletteAnswer = z.object({
  anchor: z.string(),
  tokens: z.record(
    z.string(),
    z.object({
      $type: z.literal("color"),
      $value: z.object({
        hex: z.string().optional(),
        components: z.array(z.union([z.number(), z.literal("none")])),
      }),
    }),
  ),
  hex: z.string(),
});

describe("[unit] mockup design routes", function () {
  this.timeout(OP_TIMEOUT);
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

  it("reads the DMS default with its public variables on a project without design/", async () => {
    const answer = await served().owner.get(MOCKUP_DESIGN_API);

    const { data } = designAnswer.parse(answer.data);
    expect(data.design.exists).to.equal(false);
    expect(data.publicVariables.map(({ name }) => name)).to.include(
      "--ui-radius",
    );
    expect(data.hostedFonts).to.include("Inter");
  });

  it("previews a change in light and dark and writes nothing", async () => {
    const answer = await served().owner.post(`${MOCKUP_DESIGN_API}/preview`, {
      tokens: { base: RADIUS },
    });

    const { values } = previewAnswer.parse(answer.data).data;
    expect(values.light["--ui-radius"]).to.equal("0.5rem");
    expect(values.dark["--ui-radius"]).to.equal("0.5rem");
    expect(existsSync(designPath("theme.json"))).to.equal(false);
  });

  it("writes a change, and refuses the next one sent against the version before it", async () => {
    const { owner } = served();
    const before = designAnswer.parse((await owner.get(MOCKUP_DESIGN_API)).data)
      .data.design.version;

    const written = await owner.patch(MOCKUP_DESIGN_API, {
      action: "Round the corners more",
      tokens: { base: RADIUS },
      expectedVersion: before,
    });
    const stale = await owner.patch(MOCKUP_DESIGN_API, {
      action: "Round the corners less",
      tokens: { base: { ui: { radius: null } } },
      expectedVersion: before,
    });

    expect(written.data).to.include({ ok: true });
    expect(refusal.parse(stale.data).error.code).to.equal("stale");
    const after = designAnswer.parse((await owner.get(MOCKUP_DESIGN_API)).data)
      .data.design;
    expect(after.exists).to.equal(true);
    expect(after.version).to.not.equal(before);
  });

  it("refuses a body design_update would refuse, and a preview with logo files", async () => {
    const { owner } = served();

    const unknownKey = await owner.patch(MOCKUP_DESIGN_API, {
      action: "Tune",
      colours: {},
    });
    const withUpload = await owner.post(`${MOCKUP_DESIGN_API}/preview`, {
      uploads: [
        {
          slot: "default",
          mode: "light",
          contentType: "image/png",
          base64Content: "",
        },
      ],
    });

    expect(unknownKey.status).to.equal(400);
    expect(withUpload.status).to.equal(400);
    expect(existsSync(designPath("theme.json"))).to.equal(false);
  });

  it("refuses a theme design_update would refuse, with the same 400 as any other key (fails when the theme is any JSON object)", async () => {
    const answer = await served().owner.patch(MOCKUP_DESIGN_API, {
      action: "Tune",
      theme: { colours: { primary: "violet" } },
    });

    expect(answer.status).to.equal(400);
    expect(badRequest.parse(answer.data).message).to.include("colours");
    expect(existsSync(designPath("theme.json"))).to.equal(false);
  });

  it("refuses a body nested deeper than any design with a 400 (fails when the schema recurses into it and the stack overflows)", async () => {
    const { owner } = served();

    const written = await sendNested(owner, "PATCH", MOCKUP_DESIGN_API);
    const previewed = await sendNested(owner, "POST", PREVIEW);

    expect(written.status).to.equal(400);
    expect(previewed.status).to.equal(400);
    expect(badRequest.parse(written.data).message).to.include("deep");
  });

  it("refuses a palette, like a preview, where the builder is not enabled (fails when the palette route skips the check)", async () => {
    const { owner } = served();

    const [palette, preview] = await withBuilderDisabled(() =>
      Promise.all([
        owner.post(`${MOCKUP_DESIGN_API}/palette`, { color: "#ff00ff" }),
        owner.post(`${MOCKUP_DESIGN_API}/preview`, {}),
      ]),
    );

    expect(preview.status).to.not.equal(200);
    expect(palette.status).to.equal(preview.status);
    expect(palette.data).to.deep.equal(preview.data);
  });

  it("makes eleven steps from one colour, the colour itself on its anchor step", async () => {
    const answer = await served().owner.post(`${MOCKUP_DESIGN_API}/palette`, {
      color: "#ff00ff",
    });

    const { anchor, tokens } = paletteAnswer.parse(answer.data);
    expect(Object.keys(tokens)).to.have.length(11);
    expect(tokens[anchor]?.$value.hex).to.equal("#ff00ff");
  });

  it("refuses a palette from what is not a colour", async () => {
    const answer = await served().owner.post(`${MOCKUP_DESIGN_API}/palette`, {
      color: "url(x)",
    });

    expect(answer.status).to.equal(400);
  });
});

describe("[unit] mockup design palette route", function () {
  this.timeout(OP_TIMEOUT);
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

  it("derives a secondary from the seed's hue turned, and says which colour it made it from (fails when the secondary is the seed's own palette)", async () => {
    const answer = await served().owner.post(`${MOCKUP_DESIGN_API}/palette`, {
      color: "#ff00ff",
      derive: "secondary",
    });

    const { tokens, hex } = paletteAnswer.parse(answer.data);
    expect(hex).to.match(/^#[\da-f]{6}$/);
    expect(hex).to.not.equal("#ff00ff");
    expect(
      Object.values(tokens).map(({ $value }) => $value.hex),
    ).to.not.include("#ff00ff");
  });

  it("keeps the colour a role was made from as typed, and refuses a seed that is both a colour and a palette (fails when the write drops or rewrites the colour typed)", async () => {
    const { owner } = served();
    const seeds = {
      primary: { color: "#E11D48", palette: null, shades: null },
    };

    const written = await owner.patch(MOCKUP_DESIGN_API, {
      action: "Make primary from #E11D48",
      theme: { $extensions: { "com.antelopejs.dms": { seeds } } },
    });
    const both = await owner.patch(MOCKUP_DESIGN_API, {
      action: "Make primary from two things",
      theme: {
        $extensions: {
          "com.antelopejs.dms": {
            seeds: { info: { color: "#0ea5e9", palette: "sky" } },
          },
        },
      },
    });

    expect(written.data).to.include({ ok: true });
    expect(refusal.parse(both.data).error.code).to.equal("invalid_config");
    const theme = seededTheme.parse((await owner.get(MOCKUP_DESIGN_API)).data)
      .data.design.document.theme;
    expect(theme.$extensions["com.antelopejs.dms"].seeds).to.deep.equal({
      primary: { color: "#E11D48" },
    });
  });

  it("caps the chroma of every step of a neutral made from a saturated colour (fails when a neutral keeps the colour's chroma)", async () => {
    const answer = await served().owner.post(`${MOCKUP_DESIGN_API}/palette`, {
      color: "#ff00ff",
      derive: "neutral",
    });

    const { tokens } = paletteAnswer.parse(answer.data);
    for (const { $value } of Object.values(tokens)) {
      expect($value.components[1]).to.be.at.most(0.03);
    }
  });
});

describe("[unit] mockup design export route", function () {
  this.timeout(OP_TIMEOUT);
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

  it("exports DESIGN.md and no DTCG document on a project without design/", async () => {
    const answer = await served().owner.get(`${MOCKUP_DESIGN_API}/export`);

    const { data } = exportAnswer.parse(answer.data);
    expect(data.dtcg).to.equal(undefined);
    expect(data.markdown).to.include("## Public variables");
    expect(data.markdown).to.include("`--ui-radius`");
  });

  it("exports what design/ holds as one DTCG document that imports back to the same files", async () => {
    const { owner } = served();
    const { version } = designAnswer.parse(
      (await owner.get(MOCKUP_DESIGN_API)).data,
    ).data.design;
    await owner.patch(MOCKUP_DESIGN_API, {
      action: "Round the corners more",
      tokens: { base: RADIUS },
      vision: "Calm and precise.",
      expectedVersion: version,
    });

    const answer = await owner.get(`${MOCKUP_DESIGN_API}/export`);

    const { dtcg, markdown } = exportAnswer.parse(answer.data).data;
    const files = importDtcg(dtcg ?? "");
    expect(Object.keys(files)).to.not.have.length(0);
    for (const [file, text] of Object.entries(files)) {
      const written = readDesignFile(file);
      if (file.endsWith(".json")) {
        expect(JSON.parse(text), file).to.deep.equal(JSON.parse(written));
      } else {
        expect(text.trim(), file).to.equal(written.trim());
      }
    }
    expect(markdown).to.include("Calm and precise.");
  });

  it("exports a token file the resolver references beyond the builder's own, such as an import's increased contrast", async () => {
    const { owner } = served();
    const { version } = designAnswer.parse(
      (await owner.get(MOCKUP_DESIGN_API)).data,
    ).data.design;
    await owner.patch(MOCKUP_DESIGN_API, {
      action: "Round the corners more",
      tokens: { base: RADIUS },
      expectedVersion: version,
    });
    writeDesignFile(
      RESOLVER,
      JSON.stringify({
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
        modifiers: {
          contrast: {
            default: "normal",
            contexts: {
              normal: [],
              increased: [{ $ref: "contrast-increased.tokens.json" }],
            },
          },
        },
        resolutionOrder: [
          { $ref: "#/sets/base" },
          { $ref: "#/modifiers/contrast" },
        ],
      }),
    );
    writeDesignFile(INCREASED, JSON.stringify(RADIUS));

    const answer = await owner.get(`${MOCKUP_DESIGN_API}/export`);

    const files = importDtcg(exportAnswer.parse(answer.data).data.dtcg ?? "");
    expect(JSON.parse(files[INCREASED] ?? "null")).to.deep.equal(RADIUS);
  });

  it("refuses the export, as the read, while design/ does not compile", async () => {
    const { owner } = served();
    const { version } = designAnswer.parse(
      (await owner.get(MOCKUP_DESIGN_API)).data,
    ).data.design;
    await owner.patch(MOCKUP_DESIGN_API, {
      action: "Round the corners more",
      tokens: { base: RADIUS },
      expectedVersion: version,
    });
    writeDesignFile("tokens/base.tokens.json", "{");

    const answer = await owner.get(`${MOCKUP_DESIGN_API}/export`);

    expect(refusal.parse(answer.data).error.code).to.equal("invalid_config");
  });
});

describe("[unit] mockup design routes starting from a preset", function () {
  this.timeout(OP_TIMEOUT);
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

  it("answers the document a start from a preset would write, and the write of the same update stores that document; a preview that answers the values alone, or leaves the preset out of the document, fails", async () => {
    const { owner } = served();
    const change = {
      preset: "terminal",
      theme: { roles: { primary: "violet" } },
      tokens: { base: RADIUS },
    };

    const previewed = previewedDocument.parse(
      (await owner.post(PREVIEW, change)).data,
    ).data;
    expect(existsSync(designPath("theme.json"))).to.equal(false);
    await owner.patch(MOCKUP_DESIGN_API, {
      action: "Start from the terminal look",
      ...change,
    });
    const stored = readDocument.parse((await owner.get(MOCKUP_DESIGN_API)).data)
      .data.design.document;

    expect(previewed.document).to.deep.equal(stored);
    expect(previewed.document.tokens.base).to.deep.include(RADIUS);
    expect(previewed.document.theme)
      .to.deep.include({ colorModes: ["dark"] })
      .and.to.have.nested.property("roles.primary", "violet");
    expect(previewed.values.light["--ui-radius"]).to.equal("0.5rem");
  });

  it("answers the color modes the previewed design supports, dark alone for a dark-only preset and both for the DMS default (fails when the preview leaves them out, and the start screen draws a dark-only preset in light)", async () => {
    const { owner } = served();
    const terminal = previewedModes.parse(
      (await owner.post(PREVIEW, { preset: "terminal" })).data,
    );
    const dmsDefault = previewedModes.parse(
      (await owner.post(PREVIEW, { preset: "dms-default" })).data,
    );

    expect(terminal.data.colorModes).to.deep.equal(["dark"]);
    expect(dmsDefault.data.colorModes).to.deep.equal(["light", "dark"]);
  });

  it("refuses a preset the DMS does not ship, in a preview and in a write, and writes nothing", async () => {
    const { owner } = served();

    const previewed = await owner.post(PREVIEW, { preset: "brutalism" });
    const written = await owner.patch(MOCKUP_DESIGN_API, {
      action: "Start from a look",
      preset: "brutalism",
    });

    expect(previewed.status).to.equal(400);
    expect(written.status).to.equal(400);
    expect(existsSync(designPath("theme.json"))).to.equal(false);
  });
});
