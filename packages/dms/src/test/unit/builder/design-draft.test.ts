import { expect } from "chai";
import type {
  BuilderError,
  DesignUpdate,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import {
  ApplyDesignDraft,
  DiscardDesignDraft,
  GetDesign,
  RestoreDesignDraft,
  SetDesignEdits,
  UpdateDesign,
} from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  designFileNames,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignFile,
  readDesignJson,
} from "./helpers/design-harness";
import {
  createMockup,
  draftFileNames,
  draftPath,
  hasDraft,
  readMockupsSettings,
} from "./helpers/design-draft-harness";
import { SVG_LOGO, upload } from "./helpers/design-logos-harness";

const SHOP = { mockup: "shop" };

function update(change: Omit<DesignUpdate, "action">): DesignUpdate {
  return { action: "Tune the design system", ...change };
}

function errorOf<T>(result: OpResult<T>): BuilderError | undefined {
  return result.ok ? undefined : result.error;
}

async function setProjectRole(role: string, palette: string): Promise<void> {
  expectOk(
    await UpdateDesign(update({ theme: { roles: { [role]: palette } } })),
    "UpdateDesign design/",
  );
}

async function setDraftRole(role: string, palette: string): Promise<string> {
  return expectOk(
    await UpdateDesign(update({ theme: { roles: { [role]: palette } } }), SHOP),
    "UpdateDesign draft",
  ).version;
}

async function roles(mockup?: string) {
  const design = expectOk(
    await GetDesign(mockup === undefined ? undefined : { mockup }),
    "GetDesign",
  );
  return design.compiled.colors;
}

describe("a mockup's design draft", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    createMockup("shop");
    await setProjectRole("primary", "emerald");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("keeps a change in the mockup's draft and leaves design/ as it was; a write to design/ fails it", async () => {
    const before = readDesignFile("theme.json");
    await setDraftRole("primary", "violet");

    expect(readDesignFile("theme.json")).to.equal(before);
    expect((await roles()).primary).to.equal("emerald");
    expect((await roles("shop")).primary).to.equal("violet");
    const draft = expectOk(await GetDesign(SHOP), "GetDesign").draft;
    expect(draft).to.deep.include({
      mockup: "shop",
      exists: true,
      changes: ["/theme/roles/primary"],
      overlaps: [],
    });
    expect(draftFileNames().includes("theme.json")).to.equal(true);
  });

  it("reads design/ for a mockup without a draft, with the same version, so the first draft write passes its stale check", async () => {
    const project = expectOk(await GetDesign(), "GetDesign");
    const shop = expectOk(await GetDesign(SHOP), "GetDesign");
    expect(shop.version).to.equal(project.version);
    expect(shop.draft?.exists).to.equal(false);
    expect(shop.edits).to.equal("draft");
    expectOk(
      await UpdateDesign(update({ theme: { roles: { info: "sky" } } }), {
        ...SHOP,
        expectedVersion: shop.version,
      }),
      "UpdateDesign",
    );
  });

  it("refuses a draft write against an older version", async () => {
    const version = await setDraftRole("primary", "violet");
    await setDraftRole("primary", "rose");
    const stale = await UpdateDesign(
      update({ theme: { roles: { primary: "sky" } } }),
      { ...SHOP, expectedVersion: version },
    );
    expect(errorOf(stale)?.code).to.equal("stale");
  });

  it("follows design/ on the values it does not change; a full copy that ignores design/ fails it", async () => {
    await setDraftRole("primary", "violet");
    await setProjectRole("secondary", "amber");

    const shop = await roles("shop");
    expect(shop.primary).to.equal("violet");
    expect(shop.secondary).to.equal("amber");
    const draft = expectOk(await GetDesign(SHOP), "GetDesign").draft;
    expect(draft?.changes).to.deep.equal(["/theme/roles/primary"]);
    expect(draft?.overlaps).to.deep.equal([]);
  });

  it("names a value both changed as an overlap, with the three values", async () => {
    await setDraftRole("primary", "violet");
    await setProjectRole("primary", "rose");

    const draft = expectOk(await GetDesign(SHOP), "GetDesign").draft;
    expect(draft?.overlaps).to.deep.equal([
      {
        pointer: "/theme/roles/primary",
        base: "emerald",
        project: "rose",
        draft: "violet",
      },
    ]);
    expect((await roles("shop")).primary).to.equal("violet");
  });
});

describe("applying a mockup's design draft", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    createMockup("shop");
    await setProjectRole("primary", "emerald");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("applies to design/ in one write that also removes the draft", async () => {
    await setDraftRole("primary", "violet");

    const applied = await ApplyDesignDraft("shop");
    const data = expectOk(applied, "ApplyDesignDraft");

    expect(readDesignJson("theme.json")).to.deep.equal({
      roles: { primary: "violet" },
    });
    expect(hasDraft()).to.equal(false);
    expect(data.changed.light["--ui-color-primary-500"]).to.be.a("string");
    const written = applied.ok ? applied.changes.map((c) => c.path) : [];
    expect(written).to.include(designPath("theme.json"));
    expect(written).to.include(draftPath("theme.json"));
    expect(expectOk(await GetDesign(), "GetDesign").version).to.equal(
      data.version,
    );
  });

  it("refuses to apply an overlap left without a choice, and applies each side chosen", async () => {
    await setDraftRole("primary", "violet");
    await setDraftRole("info", "sky");
    await setProjectRole("primary", "rose");
    await setProjectRole("info", "teal");

    const refused = await ApplyDesignDraft("shop", {
      keep: { "/theme/roles/primary": "project" },
    });
    expect(errorOf(refused)?.code).to.equal("unsupported");
    expect(readDesignJson("theme.json")).to.deep.include({
      roles: { primary: "rose", info: "teal" },
    });

    expectOk(
      await ApplyDesignDraft("shop", {
        keep: {
          "/theme/roles/primary": "project",
          "/theme/roles/info": "draft",
        },
      }),
      "ApplyDesignDraft",
    );
    expect(readDesignJson("theme.json")).to.deep.equal({
      roles: { primary: "rose", info: "sky" },
    });
  });

  it("takes an apply back: design/ and the draft as they were; refused once design/ changed since", async () => {
    await setDraftRole("primary", "violet");
    const before = readDesignFile("theme.json");
    expectOk(await ApplyDesignDraft("shop"), "ApplyDesignDraft");

    expectOk(await RestoreDesignDraft("shop"), "RestoreDesignDraft");
    expect(readDesignFile("theme.json")).to.equal(before);
    expect((await roles("shop")).primary).to.equal("violet");

    expectOk(await ApplyDesignDraft("shop"), "ApplyDesignDraft");
    await setProjectRole("info", "sky");
    expect(errorOf(await RestoreDesignDraft("shop"))?.code).to.equal("stale");
  });

  it("discards the draft, and takes the discard back", async () => {
    await setDraftRole("primary", "violet");
    const discarded = expectOk(
      await DiscardDesignDraft("shop"),
      "DiscardDesignDraft",
    );
    expect(discarded.exists).to.equal(false);
    expect(hasDraft()).to.equal(false);
    expect((await roles("shop")).primary).to.equal("emerald");

    expectOk(await RestoreDesignDraft("shop"), "RestoreDesignDraft");
    expect((await roles("shop")).primary).to.equal("violet");
    expect(errorOf(await RestoreDesignDraft("shop"))?.code).to.equal(
      "not_found",
    );
  });
});

describe("a mockup's design draft and design/", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    createMockup("shop");
    await setProjectRole("primary", "emerald");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("removes a draft its update takes back to design/, so it reads as design/ again", async () => {
    await setDraftRole("primary", "violet");
    const back = await setDraftRole("primary", "emerald");

    expect(hasDraft()).to.equal(false);
    const shop = expectOk(await GetDesign(SHOP), "GetDesign");
    expect(shop.draft?.exists).to.equal(false);
    expect(shop.version).to.equal(back);
  });

  it("writes a logo upload to the draft's brand/, and design/ gets it on apply", async () => {
    expectOk(
      await UpdateDesign(
        update({
          uploads: [upload("default", "light", SVG_LOGO, "image/svg+xml")],
        }),
        SHOP,
      ),
      "UpdateDesign",
    );
    expect(designFileNames("brand")).to.deep.equal([]);
    expect(draftFileNames("brand")).to.have.length(1);

    expectOk(await ApplyDesignDraft("shop"), "ApplyDesignDraft");
    expect(designFileNames("brand")).to.have.length(1);
  });

  it("refuses a mockup that does not exist, or a name that leaves mockups/", async () => {
    for (const mockup of ["ghost", "../design", "shop/.", "shop/../x"]) {
      const answer = await UpdateDesign(
        update({ theme: { roles: { primary: "violet" } } }),
        { mockup },
      );
      expect(errorOf(answer)?.code, mockup).to.equal("not_found");
    }
    expect(designFileNames()).to.not.include("design-draft");
  });

  it("switches to direct edits only once no mockup holds a draft, and then refuses a draft write", async () => {
    await setDraftRole("primary", "violet");
    const refused = await SetDesignEdits("direct");
    expect(errorOf(refused)).to.deep.include({ code: "unsupported" });
    expect(JSON.stringify(errorOf(refused))).to.contain("shop");

    expectOk(await DiscardDesignDraft("shop"), "DiscardDesignDraft");
    expectOk(await SetDesignEdits("direct"), "SetDesignEdits");
    expect(readMockupsSettings()).to.deep.equal({ designEdits: "direct" });
    expect(expectOk(await GetDesign(), "GetDesign").edits).to.equal("direct");
    const write = await UpdateDesign(
      update({ theme: { roles: { primary: "violet" } } }),
      SHOP,
    );
    expect(errorOf(write)?.code).to.equal("unsupported");
  });
});
