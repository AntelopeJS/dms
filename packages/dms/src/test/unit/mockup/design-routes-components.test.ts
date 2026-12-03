import { expect } from "chai";
import { z } from "zod";
import { GetDesign, UpdateDesign } from "../../../implementations/dms-builder";
import { projectCodeUsages } from "../../../implementations/dms-builder/engine/code-usages";
import { exportDesign } from "../../../implementations/dms-builder/engine/design-export";
import {
  previewDesign,
  previewDocument,
} from "../../../implementations/dms-builder/engine/design-preview";
import { type DesignOperations, MOCKUP_DESIGN_API } from "../../../mockup";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";
import { serveMockupRoutes } from "../../helpers/mockup-routes";

const ENGINE: DesignOperations = {
  get: GetDesign,
  update: UpdateDesign,
  preview: previewDesign,
  usages: projectCodeUsages,
  compile: previewDocument,
  export: exportDesign,
};

const settings = z.record(z.string(), z.record(z.string(), z.string()));

const designAnswer = z.object({
  ok: z.literal(true),
  data: z.object({
    design: z.object({
      version: z.string(),
      document: z
        .object({
          theme: z.object({
            components: z.record(z.string(), settings).optional(),
          }),
        })
        .optional(),
    }),
  }),
});

const refusal = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.string() }),
});

type DesignRead = z.infer<typeof designAnswer>["data"]["design"];

describe("[unit] mockup design routes, atom settings", function () {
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

  async function read(): Promise<DesignRead> {
    const answer = await served().owner.get(MOCKUP_DESIGN_API);
    return designAnswer.parse(answer.data).data.design;
  }

  it("writes an atom setting into theme.json and takes it back with null (fails when the theme patch drops components)", async () => {
    const { owner } = served();

    const set = await owner.patch(MOCKUP_DESIGN_API, {
      action: "Round the primary buttons",
      theme: { components: { button: { primary: { radius: "full" } } } },
      expectedVersion: (await read()).version,
    });
    expect(set.data).to.include({ ok: true });
    expect((await read()).document?.theme.components).to.deep.equal({
      button: { primary: { radius: "full" } },
    });

    const reset = await owner.patch(MOCKUP_DESIGN_API, {
      action: "Undo: Round the primary buttons",
      theme: { components: { button: null } },
      expectedVersion: (await read()).version,
    });
    expect(reset.data).to.include({ ok: true });
    expect((await read()).document?.theme.components ?? {}).to.deep.equal({});
  });

  it("refuses an atom setting off the closed list and writes nothing (fails when theme.json takes any setting)", async () => {
    const before = await read();

    const answer = await served().owner.patch(MOCKUP_DESIGN_API, {
      action: "Tint the primary buttons",
      theme: { components: { button: { primary: { fill: "soft" } } } },
      expectedVersion: before.version,
    });

    expect(refusal.parse(answer.data).error.code).to.equal("invalid_config");
    expect((await read()).version).to.equal(before.version);
  });
});
