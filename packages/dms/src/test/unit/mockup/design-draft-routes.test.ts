import { expect } from "chai";
import { z } from "zod";
import { MOCKUP_DESIGN_API } from "../../../mockup";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignJson,
} from "../builder/helpers/design-harness";
import {
  createMockup,
  hasDraft,
  readMockupsSettings,
} from "../builder/helpers/design-draft-harness";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { ENGINE_DESIGN } from "../../helpers/design-engine";
import { serveMockupRoutes } from "../../helpers/mockup-routes";

const SHOP = `${MOCKUP_DESIGN_API}?mockup=shop`;

const values = z.record(z.string(), z.string());
const compiled = z.object({ light: values, dark: values });

const readAnswer = z.object({
  ok: z.literal(true),
  data: z.object({
    design: z.object({
      version: z.string(),
      edits: z.enum(["draft", "direct"]),
      compiled: z.object({ colors: z.record(z.string(), z.string()) }),
      draft: z
        .object({ exists: z.boolean(), changes: z.array(z.string()) })
        .optional(),
    }),
    project: z
      .object({
        values: compiled,
        document: z
          .object({ theme: z.record(z.string(), z.json()) })
          .optional(),
      })
      .optional(),
    projectDirectory: z.string(),
  }),
});

const previewAnswer = z.object({
  ok: z.literal(true),
  data: z.object({ values: compiled }),
});

const exportAnswer = z.object({
  ok: z.literal(true),
  data: z.object({ markdown: z.string() }),
});

const refusal = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.string() }),
});

const VIOLET = {
  action: "Try violet",
  theme: { roles: { primary: "violet" } },
};

const GREEN = {
  action: "Try green",
  theme: { roles: { primary: "green" } },
};

/** Starts the draft of `shop` as the AI tools do, with the engine: a route write to a mockup that holds no draft writes its design system instead. */
async function startDraft(update = VIOLET): Promise<void> {
  const started = await ENGINE_DESIGN.update(update, { mockup: "shop" });
  expect(started.ok, JSON.stringify(started)).to.equal(true);
}

describe("[unit] mockup design routes on a mockup's draft", function () {
  this.timeout(OP_TIMEOUT);
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, pages: [] }),
    undefined,
    undefined,
    ENGINE_DESIGN,
  );

  beforeEach(() => {
    createDesignFixture();
    createMockup("shop");
  });

  afterEach(destroyDesignFixture);

  async function read(url: string) {
    return readAnswer.parse((await served().owner.get(url)).data).data;
  }

  it("writes ?mockup= to a draft the mockup holds and reads it with what design/ draws under it; a route that drops the mockup writes design/ and fails it", async () => {
    const { owner } = served();
    const before = await read(SHOP);
    expect(before.design.draft?.exists).to.equal(false);
    expect(before.project).to.equal(undefined);
    await startDraft(GREEN);
    const written = await owner.patch(SHOP, {
      ...VIOLET,
      expectedVersion: (await read(SHOP)).design.version,
    });
    expect(written.status, JSON.stringify(written.data)).to.equal(200);
    const after = await read(SHOP);
    expect(after.design.compiled.colors.primary).to.equal("violet");
    expect(after.design.draft?.changes).to.deep.equal(["/theme/roles/primary"]);
    expect(after.project?.values.light["--ui-color-primary-500"]).to.be.a(
      "string",
    );
    expect(after.project?.document?.theme).to.not.have.nested.property(
      "roles.primary",
      "violet",
    );
    expect(
      (await read(MOCKUP_DESIGN_API)).design.compiled.colors.primary,
    ).to.not.equal("violet");
    expect(after.projectDirectory).to.equal(before.projectDirectory);
    expect(after.projectDirectory).to.match(/[/\\]design$/u);
  });

  it("previews and exports over the draft", async () => {
    const { owner } = served();
    await startDraft();

    const preview = previewAnswer.parse(
      (await owner.post(`${MOCKUP_DESIGN_API}/preview?mockup=shop`, {})).data,
    ).data;
    const project = previewAnswer.parse(
      (await owner.post(`${MOCKUP_DESIGN_API}/preview`, {})).data,
    ).data;
    expect(preview.values.light["--ui-color-primary-500"]).to.not.equal(
      project.values.light["--ui-color-primary-500"],
    );

    const draftExport = exportAnswer.parse(
      (await owner.get(`${MOCKUP_DESIGN_API}/export?mockup=shop`)).data,
    ).data;
    const projectExport = exportAnswer.parse(
      (await owner.get(`${MOCKUP_DESIGN_API}/export`)).data,
    ).data;
    expect(draftExport.markdown).to.not.equal(projectExport.markdown);
  });

  it("applies the draft to design/, and restores it", async () => {
    const { owner } = served();
    await startDraft();

    const applied = await owner.post(
      `${MOCKUP_DESIGN_API}/draft/apply?mockup=shop`,
      {},
    );
    expect(applied.status, JSON.stringify(applied.data)).to.equal(200);
    expect(readDesignJson("theme.json")).to.deep.equal({
      roles: { primary: "violet" },
    });
    expect(hasDraft()).to.equal(false);

    const restored = await owner.post(
      `${MOCKUP_DESIGN_API}/draft/restore?mockup=shop`,
      {},
    );
    expect(restored.status).to.equal(200);
    expect(hasDraft()).to.equal(true);
    expect(
      (await read(MOCKUP_DESIGN_API)).design.compiled.colors.primary,
    ).to.not.equal("violet");
  });

  it("switches to direct edits only once the draft is discarded", async () => {
    const { owner } = served();
    await startDraft();

    const refused = await owner.put(`${MOCKUP_DESIGN_API}/edits`, {
      edits: "direct",
    });
    expect(refusal.parse(refused.data).error.code).to.equal("unsupported");

    await owner.post(`${MOCKUP_DESIGN_API}/draft/discard?mockup=shop`, {});
    const switched = await owner.put(`${MOCKUP_DESIGN_API}/edits`, {
      edits: "direct",
    });
    expect(switched.status).to.equal(200);
    expect(readMockupsSettings()).to.deep.equal({ designEdits: "direct" });
    expect((await read(MOCKUP_DESIGN_API)).design.edits).to.equal("direct");
  });

  it("refuses a name that is not a mockup's, and a member, before anything is read or written", async () => {
    const { owner } = served();
    const bad = await owner.patch(
      `${MOCKUP_DESIGN_API}?mockup=..%2Fdesign`,
      VIOLET,
    );
    expect(bad.status).to.equal(404);
    const member = authorizedClient((await registerUser()).accessToken);
    for (const answer of [
      await member.get(SHOP),
      await member.patch(SHOP, VIOLET),
      await member.post(`${MOCKUP_DESIGN_API}/draft/apply?mockup=shop`, {}),
      await member.put(`${MOCKUP_DESIGN_API}/edits`, { edits: "direct" }),
    ]) {
      expect(answer.status).to.equal(403);
    }
    expect(hasDraft()).to.equal(false);
  });
});
