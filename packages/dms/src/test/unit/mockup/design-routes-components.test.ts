import { expect } from "chai";
import { z } from "zod";
import { MOCKUP_DESIGN_API } from "../../../mockup";
import { serveDesign } from "../../helpers/design-engine";

const settings = z.record(z.string(), z.record(z.string(), z.string()));

const designAnswer = z.object({
  ok: z.literal(true),
  data: z.object({
    componentsCss: z.string(),
    ui: z.record(
      z.string(),
      z.object({ defaultVariants: z.record(z.string(), z.string()) }),
    ),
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

const previewAnswer = z.object({
  ok: z.literal(true),
  data: z.object({
    componentsCss: z.string(),
    ui: z.record(
      z.string(),
      z.object({ defaultVariants: z.record(z.string(), z.string()) }),
    ),
  }),
});

const refusal = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.string() }),
});

type DesignRead = z.infer<typeof designAnswer>["data"]["design"];

describe("[unit] mockup design routes, atom settings", function () {
  const owner = serveDesign(this);

  async function read(): Promise<DesignRead> {
    const answer = await owner().get(MOCKUP_DESIGN_API);
    return designAnswer.parse(answer.data).data.design;
  }

  async function surfaceCss(): Promise<string> {
    const answer = await owner().get(MOCKUP_DESIGN_API);
    return designAnswer.parse(answer.data).data.componentsCss;
  }

  async function atomUi() {
    const answer = await owner().get(MOCKUP_DESIGN_API);
    return designAnswer.parse(answer.data).data.ui;
  }

  it("writes an atom setting into theme.json and takes it back with null (fails when the theme patch drops components)", async () => {
    const client = owner();

    const set = await client.patch(MOCKUP_DESIGN_API, {
      action: "Round the primary buttons",
      theme: { components: { button: { primary: { radius: "full" } } } },
      expectedVersion: (await read()).version,
    });
    expect(set.data).to.include({ ok: true });
    expect((await read()).document?.theme.components).to.deep.equal({
      button: { primary: { radius: "full" } },
    });

    const reset = await client.patch(MOCKUP_DESIGN_API, {
      action: "Undo: Round the primary buttons",
      theme: { components: { button: null } },
      expectedVersion: (await read()).version,
    });
    expect(reset.data).to.include({ ok: true });
    expect((await read()).document?.theme.components ?? {}).to.deep.equal({});
  });

  it("answers the rules of the design's atom settings for the editor's surfaces, and a preview's for a change not written (fails when the editor can only draw the settings design/'s stylesheet holds)", async () => {
    const client = owner();
    expect(await surfaceCss()).to.equal("");

    await client.patch(MOCKUP_DESIGN_API, {
      action: "Round the primary buttons",
      theme: { components: { button: { primary: { radius: "full" } } } },
      expectedVersion: (await read()).version,
    });
    expect(await surfaceCss()).to.include(
      '[data-dms-design-surface] :is(.dms-atom--button, [data-dms-atom~="button"]).dms-atom-color--primary { border-radius: calc(infinity * 1px); }',
    );

    const version = (await read()).version;
    const preview = previewAnswer.parse(
      (
        await client.post(`${MOCKUP_DESIGN_API}/preview`, {
          theme: { components: { card: { "*": { radius: "none" } } } },
        })
      ).data,
    );
    expect(preview.data.componentsCss).to.include("border-radius: 0;");
    expect((await read()).version).to.equal(version);
  });

  it("answers the default variants of the atoms with the rules, for the design read and for a preview (fails when the page preview cannot draw the fill and the colour a design sets)", async () => {
    const client = owner();
    expect(await atomUi()).to.deep.equal({});

    await client.patch(MOCKUP_DESIGN_API, {
      action: "Outline the buttons",
      theme: { components: { button: { "*": { fill: "outline" } } } },
      expectedVersion: (await read()).version,
    });
    expect((await atomUi()).button?.defaultVariants.variant).to.equal(
      "outline",
    );

    const preview = previewAnswer.parse(
      (
        await client.post(`${MOCKUP_DESIGN_API}/preview`, {
          theme: { components: { badge: { "*": { color: "success" } } } },
        })
      ).data,
    );
    expect(preview.data.ui.badge?.defaultVariants.color).to.equal("success");
  });

  it("refuses an atom setting off the closed list and writes nothing (fails when theme.json takes any setting)", async () => {
    const before = await read();

    const answer = await owner().patch(MOCKUP_DESIGN_API, {
      action: "Tint the primary buttons",
      theme: { components: { button: { primary: { fill: "soft" } } } },
      expectedVersion: before.version,
    });

    expect(refusal.parse(answer.data).error.code).to.equal("invalid_config");
    expect((await read()).version).to.equal(before.version);
  });
});
