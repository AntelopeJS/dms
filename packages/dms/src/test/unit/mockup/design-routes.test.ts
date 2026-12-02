import { existsSync } from "node:fs";
import { expect } from "chai";
import { z } from "zod";
import {
  getDesign,
  previewDesign,
  updateDesign,
} from "../../../implementations/dms-builder/engine/design";
import {
  type DesignOperations,
  MOCKUP_DESIGN_API,
} from "../../../mockup/design-routes";
import {
  createDesignFixture,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";
import { serveMockupRoutes } from "../../helpers/mockup-routes";

const RADIUS = {
  ui: {
    radius: { $type: "dimension", $value: { value: 0.5, unit: "rem" } },
  },
};

/** The builder's engine itself: the unit harness does not enable the builder the interface routes to. */
const ENGINE: DesignOperations = {
  get: getDesign,
  update: updateDesign,
  preview: async (update) => previewDesign(update),
};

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

const refusal = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.string() }),
});

const paletteAnswer = z.object({
  anchor: z.string(),
  tokens: z.record(
    z.string(),
    z.object({
      $type: z.literal("color"),
      $value: z.object({ hex: z.string().optional() }),
    }),
  ),
});

describe("[unit] mockup design routes", function () {
  this.timeout(OP_TIMEOUT);
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, pages: [] }),
    undefined,
    undefined,
    ENGINE,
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
