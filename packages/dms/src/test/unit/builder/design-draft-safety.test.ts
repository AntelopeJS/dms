import { expect } from "chai";
import type {
  BuilderError,
  DesignUpdate,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import {
  ApplyDesignDraft,
  GetDesign,
  UpdateDesign,
} from "../../../implementations/dms-builder";
import { designDirectoryFor } from "../../../implementations/dms-builder/engine";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  designFileNames,
  designPath,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignFile,
  readDesignJson,
  writeDesignFile,
} from "./helpers/design-harness";
import {
  blockUndo,
  createMockup,
  draftPath,
  folderNames,
  hasDraft,
  linkDraftTo,
  linkMockupOutside,
} from "./helpers/design-draft-harness";
import { OTHER_PNG, PNG_LOGO, upload } from "./helpers/design-logos-harness";

const SHOP = { mockup: "shop" };
const WOFF2 = Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(12)]);
const LICENSE =
  "Copyright 2016 The Inter Project Authors\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\n";

function update(change: Omit<DesignUpdate, "action">): DesignUpdate {
  return { action: "Tune the design system", ...change };
}

function errorOf<T>(result: OpResult<T>): BuilderError | undefined {
  return result.ok ? undefined : result.error;
}

function role(name: string, palette: string): DesignUpdate {
  return update({ theme: { roles: { [name]: palette } } });
}

const realFetch = globalThis.fetch;

/** Answers font downloads once `release` is called, and calls `asked` on the first request. */
function holdFonts(asked: () => void): () => void {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first = true;
  globalThis.fetch = async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    if (first) {
      first = false;
      asked();
    }
    await released;
    return new Response(
      url.endsWith("/LICENSE") ? LICENSE : new Uint8Array(WOFF2),
    );
  };
  return release;
}

describe("a mockup's design draft under concurrent writes", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    createMockup("shop");
    expectOk(await UpdateDesign(role("primary", "emerald")), "UpdateDesign");
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    destroyDesignFixture();
  });

  it("keeps a write that answered ok when the write that started the draft fails after it; removing the draft on any failed start fails it", async () => {
    let asked: () => void = () => undefined;
    const fetching = new Promise<void>((resolve) => {
      asked = resolve;
    });
    const release = holdFonts(asked);
    const slow = UpdateDesign(
      update({
        tokens: {
          base: {
            font: { sans: { $type: "fontFamily", $value: ["Inter"] } },
          },
        },
      }),
      SHOP,
    );
    await fetching;
    expectOk(await UpdateDesign(role("info", "teal"), SHOP), "UpdateDesign");
    release();

    expect(errorOf(await slow)?.code).to.equal("stale");
    expect(hasDraft()).to.equal(true);
    const shop = expectOk(await GetDesign(SHOP), "GetDesign");
    expect(shop.compiled.colors.info).to.equal("teal");
  });
});

describe("a mockup's design draft where links lead", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    createMockup("shop");
    expectOk(await UpdateDesign(role("primary", "emerald")), "UpdateDesign");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("refuses a draft that is a link to design/, and design/ stays as it was", async () => {
    const before = readDesignFile("theme.json");
    linkDraftTo(designPath(""));

    const answer = await UpdateDesign(role("primary", "violet"), SHOP);

    expect(errorOf(answer)?.code).to.equal("unsupported");
    expect(readDesignFile("theme.json")).to.equal(before);
  });

  it("refuses a mockup folder that links out of the project, and writes nothing there", async () => {
    const outside = linkMockupOutside("away");

    const answer = await UpdateDesign(role("primary", "violet"), {
      mockup: "away",
    });

    expect(errorOf(answer)?.code).to.equal("unsupported");
    expect(folderNames(outside)).to.deep.equal(["spec.json"]);
  });
});

describe("applying a mockup's design draft safely", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    createMockup("shop");
    expectOk(await UpdateDesign(role("primary", "emerald")), "UpdateDesign");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("writes no logo file the applied theme no longer points at, when design/ replaced the logo after the draft started", async () => {
    expectOk(
      await UpdateDesign(
        update({
          uploads: [upload("default", "light", PNG_LOGO, "image/png")],
        }),
      ),
      "UpdateDesign",
    );
    expectOk(await UpdateDesign(role("info", "teal"), SHOP), "UpdateDesign");
    expectOk(
      await UpdateDesign(
        update({
          uploads: [upload("default", "light", OTHER_PNG, "image/png")],
        }),
      ),
      "UpdateDesign",
    );
    const projectLogos = designFileNames("brand");

    expectOk(await ApplyDesignDraft("shop"), "ApplyDesignDraft");

    expect(designFileNames("brand")).to.deep.equal(projectLogos);
    expect(readDesignJson("theme.json")).to.deep.include({
      roles: { primary: "emerald", info: "teal" },
    });
  });

  it("changes nothing when the undo of the apply cannot be kept", async () => {
    expectOk(await UpdateDesign(role("info", "teal"), SHOP), "UpdateDesign");
    const before = readDesignFile("theme.json");
    blockUndo();

    let failed = false;
    try {
      const answer = await ApplyDesignDraft("shop");
      failed = !answer.ok;
    } catch {
      failed = true;
    }

    expect(failed).to.equal(true);
    expect(readDesignFile("theme.json")).to.equal(before);
    expect(hasDraft()).to.equal(true);
  });
});

describe("the design directory a mockup's compile reads", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    createDesignFixture();
    createMockup("shop");
    expectOk(await UpdateDesign(role("primary", "emerald")), "UpdateDesign");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("is the mockup's draft while it holds one, and design/ without one, for another name or none (fails when a draft is not read, or a name leads anywhere else)", async () => {
    const project = designPath("").replace(/\/$/u, "");
    expect(designDirectoryFor("shop")).to.equal(project);
    expectOk(
      await UpdateDesign(role("primary", "violet"), SHOP),
      "UpdateDesign",
    );

    expect(designDirectoryFor("shop")).to.equal(draftPath());
    expect(designDirectoryFor(undefined)).to.equal(project);
    expect(designDirectoryFor("ghost")).to.equal(project);
    expect(designDirectoryFor("../design")).to.equal(project);
  });
});

describe("a mockup's design over a design/ laid out by hand", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
    createMockup("shop");
    writeDesignFile(
      "theme.json",
      JSON.stringify({ resolver: "tokens/design.resolver.json" }),
    );
    writeDesignFile(
      "tokens/design.resolver.json",
      JSON.stringify({
        version: "2025.10",
        modifiers: {
          theme: {
            default: "light",
            contexts: { light: [{ $ref: "light.tokens.json" }], dark: [] },
          },
        },
        resolutionOrder: [{ $ref: "#/modifiers/theme" }],
      }),
    );
    writeDesignFile("tokens/light.tokens.json", JSON.stringify({}));
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("reads design/ as a read with no mockup does, not editable and with no draft, and refuses a draft write (fails when the mockup's read refuses a design/ the builder cannot write)", async () => {
    const project = expectOk(await GetDesign(), "GetDesign");
    const shop = expectOk(await GetDesign(SHOP), "GetDesign shop");

    expect(shop.editable).to.equal(false);
    expect(shop.compiled).to.deep.equal(project.compiled);
    expect(shop.draft).to.deep.equal({
      mockup: "shop",
      exists: false,
      changes: [],
      overlaps: [],
    });
    const refused = await UpdateDesign(role("primary", "violet"), SHOP);
    expect(refused.ok).to.equal(false);
    expect(hasDraft()).to.equal(false);
  });
});
