import { expect } from "chai";
import type {
  BuilderError,
  DesignJson,
  DesignUpdate,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import {
  ApplyDesignDraft,
  GetDesign,
  SetDesignEdits,
  UpdateDesign,
} from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignFile,
  readDesignJson,
} from "./helpers/design-harness";
import {
  createMockup,
  draftFileNames,
  folderNames,
  hasDraft,
  linkUndoOutside,
} from "./helpers/design-draft-harness";

const SHOP = { mockup: "shop" };
const BLOG = { mockup: "blog" };
const ACCENT = "/tokens/base/color/accent";

function update(change: Omit<DesignUpdate, "action">): DesignUpdate {
  return { action: "Tune the design system", ...change };
}

function errorOf<T>(result: OpResult<T>): BuilderError | undefined {
  return result.ok ? undefined : result.error;
}

function colour(...components: number[]) {
  return { $type: "color", $value: { colorSpace: "srgb", components } };
}

function accent(tokens: DesignJson): DesignUpdate {
  return update({ tokens: { base: { color: { accent: tokens } } } });
}

describe("a mockup's draft where design/ changed a value above or below its own", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    createMockup("shop");
    createMockup("blog");
    expectOk(await UpdateDesign(accent({ 500: colour(0.1, 0.2, 0.3) })), "p0");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("names an overlap where another mockup's apply turned a group the draft adds to into a token, and keeps the draft readable (fails when the merge writes a token holding tokens)", async () => {
    expectOk(
      await UpdateDesign(accent({ 600: colour(0.2, 0.2, 0.2) }), SHOP),
      "shop",
    );
    expectOk(await UpdateDesign(accent(null), BLOG), "blog null");
    expectOk(await UpdateDesign(accent(colour(0.9, 0.1, 0.1)), BLOG), "blog");
    expectOk(await ApplyDesignDraft("blog"), "apply blog");

    const shop = expectOk(await GetDesign(SHOP), "GetDesign shop");
    expect(shop.draft?.overlaps.map(({ pointer }) => pointer)).to.deep.equal([
      ACCENT,
    ]);
    expectOk(
      await UpdateDesign(update({ theme: { roles: { info: "sky" } } }), SHOP),
      "UpdateDesign shop",
    );
    expect(errorOf(await ApplyDesignDraft("shop"))?.code).to.equal(
      "unsupported",
    );
    expectOk(
      await ApplyDesignDraft("shop", { keep: { [ACCENT]: "project" } }),
      "ApplyDesignDraft shop",
    );
    const color = readDesignJson("tokens/base.tokens.json");
    expect(JSON.stringify(color)).to.contain("0.9");
    expect(JSON.stringify(color)).to.not.contain("600");
  });

  it("names an overlap where design/ set a value the draft writes under, and design/'s side survives the apply (fails when the value is dropped silently)", async () => {
    expectOk(
      await UpdateDesign(
        update({ theme: { $extensions: { foo: { bar: 1 } } } }),
        SHOP,
      ),
      "draft",
    );
    expectOk(
      await UpdateDesign(update({ theme: { $extensions: { foo: "x" } } })),
      "design/",
    );

    const shop = expectOk(await GetDesign(SHOP), "GetDesign");
    expect(shop.draft?.overlaps).to.deep.equal([
      {
        pointer: "/theme/$extensions/foo",
        base: null,
        project: "x",
        draft: { bar: 1 },
      },
    ]);
    expect(errorOf(await ApplyDesignDraft("shop"))?.code).to.equal(
      "unsupported",
    );
    expectOk(
      await ApplyDesignDraft("shop", {
        keep: { "/theme/$extensions/foo": "project" },
      }),
      "ApplyDesignDraft",
    );
    expect(readDesignJson("theme.json")).to.deep.include({
      $extensions: { foo: "x" },
    });
  });

  it("keeps the draft as it was, with its changes to choose, when its merge over design/ does not compile (fails when a broken merge is written)", async () => {
    expectOk(
      await UpdateDesign(
        update({
          tokens: {
            base: { color: { brand: { 500: colour(0.5, 0.2, 0.1) } } },
          },
        }),
      ),
      "brand",
    );
    expectOk(
      await UpdateDesign(
        accent({ 600: { $type: "color", $value: "{color.brand.500}" } }),
        SHOP,
      ),
      "draft aliases brand",
    );
    const before = draftFileNames("tokens");
    expectOk(
      await UpdateDesign(
        update({ tokens: { base: { color: { brand: null } } } }),
      ),
      "design/ drops brand",
    );

    const shop = expectOk(await GetDesign(SHOP), "GetDesign");
    expect(shop.draft?.overlaps.map(({ pointer }) => pointer)).to.include(
      `${ACCENT}/600`,
    );
    expect(draftFileNames("tokens")).to.deep.equal(before);
    expect(
      errorOf(
        await ApplyDesignDraft("shop", {
          keep: { [`${ACCENT}/600`]: "draft" },
        }),
      )?.code,
    ).to.equal("invalid_config");
    expectOk(
      await ApplyDesignDraft("shop", {
        keep: { [`${ACCENT}/600`]: "project" },
      }),
      "ApplyDesignDraft",
    );
  });
});

describe("a mockup's draft where design/ removed its last input role", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
    createMockup("shop");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("names the input role both sides changed, not the empty object design/ keeps once its last input role is gone (fails when `inputRoles: {}` reads as a change above the draft's)", async () => {
    expectOk(
      await UpdateDesign(
        update({ theme: { inputRoles: { assistant: "info" } } }),
      ),
      "p0",
    );
    expectOk(
      await UpdateDesign(
        update({ theme: { inputRoles: { assistant: "secondary" } } }),
        SHOP,
      ),
      "shop",
    );
    expectOk(
      await UpdateDesign(
        update({ theme: { inputRoles: { assistant: null } } }),
      ),
      "p null",
    );
    expect(readDesignJson("theme.json")).to.have.deep.property(
      "inputRoles",
      {},
    );

    const shop = expectOk(await GetDesign(SHOP), "GetDesign shop");
    expect(shop.draft?.overlaps.map(({ pointer }) => pointer)).to.deep.equal([
      "/theme/inputRoles/assistant",
    ]);
  });
});

describe("a mockup's draft over vendor data under `$extensions`", function () {
  this.timeout(OP_TIMEOUT);

  const VIOLET = update({ theme: { roles: { primary: "violet" } } });

  beforeEach(() => {
    createDesignFixture();
    createMockup("shop");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("keeps an empty object design/ holds under `theme.$extensions` through the apply of a draft that does not touch it (fails when `{}` reads as unset there)", async () => {
    expectOk(
      await UpdateDesign(
        update({ theme: { $extensions: { foo: {}, bar: 1 } } }),
      ),
      "p0",
    );
    expectOk(await UpdateDesign(VIOLET, SHOP), "shop");

    expectOk(await ApplyDesignDraft("shop"), "ApplyDesignDraft");

    expect(readDesignJson("theme.json")).to.deep.include({
      $extensions: { foo: {}, bar: 1 },
      roles: { primary: "violet" },
    });
  });

  it("keeps a draft whose one change is an empty object under `$extensions`, and applies it (fails when the draft is dropped as unchanged)", async () => {
    expectOk(
      await UpdateDesign(update({ theme: { $extensions: { foo: {} } } }), SHOP),
      "shop",
    );

    expect(hasDraft()).to.equal(true);
    const shop = expectOk(await GetDesign(SHOP), "GetDesign shop");
    expect(shop.draft?.changes).to.deep.equal(["/theme/$extensions/foo"]);
    expectOk(await ApplyDesignDraft("shop"), "ApplyDesignDraft");
    expect(readDesignJson("theme.json")).to.deep.include({
      $extensions: { foo: {} },
    });
  });

  it("keeps design/'s empty object under `$extensions` when the draft follows design/ as it moves (fails when the follow rewrites the draft without it)", async () => {
    expectOk(
      await UpdateDesign(update({ theme: { $extensions: { foo: {} } } })),
      "p0",
    );
    expectOk(await UpdateDesign(VIOLET, SHOP), "shop");
    expectOk(
      await UpdateDesign(update({ theme: { roles: { info: "sky" } } })),
      "p1",
    );

    const shop = expectOk(await GetDesign(SHOP), "GetDesign shop");
    expect(shop.editable && shop.document.theme.$extensions).to.deep.equal({
      foo: {},
    });
    expectOk(await ApplyDesignDraft("shop"), "ApplyDesignDraft");
    expect(readDesignJson("theme.json")).to.deep.include({
      $extensions: { foo: {} },
      roles: { primary: "violet", info: "sky" },
    });
  });

  it("keeps an empty object under a token group's `$extensions` through an unrelated apply (fails when `{}` reads as unset in a token tree)", async () => {
    expectOk(
      await UpdateDesign(
        update({
          tokens: {
            base: {
              color: {
                a: {
                  $extensions: { "org.x": {} },
                  100: colour(0.1, 0.5, 0.2),
                },
              },
            },
          },
        }),
      ),
      "p0",
    );
    expectOk(await UpdateDesign(VIOLET, SHOP), "shop");

    expectOk(await ApplyDesignDraft("shop"), "ApplyDesignDraft");

    expect(
      readDesignJson("tokens/base.tokens.json"),
    ).to.have.deep.nested.property("color.a.$extensions", { "org.x": {} });
  });
});

describe("leaving drafts for direct edits, and where an undo goes", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    createMockup("shop");
    expectOk(
      await UpdateDesign(update({ theme: { roles: { primary: "emerald" } } })),
      "p0",
    );
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("switches to direct edits over a draft that changes nothing any more, and removes it (fails when an empty draft blocks the switch)", async () => {
    expectOk(
      await UpdateDesign(update({ theme: { roles: { info: "teal" } } }), SHOP),
      "draft",
    );
    expectOk(
      await UpdateDesign(update({ theme: { roles: { info: "teal" } } })),
      "design/ catches up",
    );

    expectOk(await SetDesignEdits("direct"), "SetDesignEdits");
    expect(hasDraft()).to.equal(false);
  });

  it("refuses to keep an undo through a link out of the project, and changes nothing (fails when the undo lands outside)", async () => {
    expectOk(
      await UpdateDesign(update({ theme: { roles: { info: "teal" } } }), SHOP),
      "draft",
    );
    const before = readDesignFile("theme.json");
    const outside = linkUndoOutside();

    expect(errorOf(await ApplyDesignDraft("shop"))?.code).to.equal(
      "unsupported",
    );
    expect(readDesignFile("theme.json")).to.equal(before);
    expect(folderNames(outside)).to.deep.equal([]);
  });
});
