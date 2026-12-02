import { expect } from "chai";
import type {
  BuilderError,
  DesignUpdate,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { GetDesign, UpdateDesign } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  designFileNames,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignFile,
  writeDesignFile,
} from "./helpers/design-harness";

const WOFF2 = Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(12)]);
const LICENSE =
  "Copyright 2016 The Inter Project Authors\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\n";

const INTER_FILES = [
  "inter-5.3.0-OFL.txt",
  "inter-5.3.0-latin-ext-wght-italic.woff2",
  "inter-5.3.0-latin-ext-wght-normal.woff2",
  "inter-5.3.0-latin-wght-italic.woff2",
  "inter-5.3.0-latin-wght-normal.woff2",
];

/** An update that sets the sans font to `stack`, or gives it back to the DMS default. */
function withFont(stack: string[] | null): DesignUpdate {
  return {
    action: "Change the body font",
    tokens: {
      base: {
        font: {
          sans: stack === null ? null : { $type: "fontFamily", $value: stack },
        },
      },
    },
  };
}

function errorOf<T>(result: OpResult<T>): BuilderError | undefined {
  return result.ok ? undefined : result.error;
}

const realFetch = globalThis.fetch;
let requestedUrls: string[] = [];

/** Answer every font request as the CDN would, or as `respond` says. */
function serveFonts(
  respond: (url: string) => Response = (url) =>
    new Response(url.endsWith("/LICENSE") ? LICENSE : new Uint8Array(WOFF2)),
): void {
  requestedUrls = [];
  globalThis.fetch = async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    requestedUrls.push(url);
    return respond(url);
  };
}

describe("fonts a design hosts", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
    serveFonts();
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    destroyDesignFixture();
  });

  it("downloads the catalog font a token names first into design/fonts", async () => {
    expectOk(
      await UpdateDesign(withFont(["Inter", "ui-sans-serif", "sans-serif"])),
      "UpdateDesign",
    );
    expect(designFileNames("fonts")).to.deep.equal(INTER_FILES);
    expect(requestedUrls).to.include(
      "https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.0/files/inter-latin-wght-normal.woff2",
    );
  });

  it("downloads no font that a stack names only as a fallback", async () => {
    expectOk(
      await UpdateDesign(withFont(["Geist", "Inter", "sans-serif"])),
      "UpdateDesign",
    );
    expect(designFileNames("fonts")).to.deep.equal([]);
    expect(requestedUrls).to.deep.equal([]);
  });

  it("writes again without the network once the font is in design/fonts", async () => {
    expectOk(
      await UpdateDesign(withFont(["Inter", "sans-serif"])),
      "UpdateDesign",
    );
    serveFonts(() => {
      throw new TypeError("fetch failed");
    });
    expectOk(
      await UpdateDesign({
        action: "Name the brand",
        theme: { brand: { name: "Maison Ocre" } },
      }),
      "UpdateDesign",
    );
    expect(requestedUrls).to.deep.equal([]);
  });

  it("removes the files of a font no token uses, and leaves the author's own", async () => {
    writeDesignFile("fonts/brand.woff2", "the author's");
    expectOk(
      await UpdateDesign(withFont(["Inter", "sans-serif"])),
      "UpdateDesign",
    );
    expectOk(
      await UpdateDesign(withFont(["Manrope", "sans-serif"])),
      "UpdateDesign",
    );
    expect(designFileNames("fonts")).to.deep.equal([
      "brand.woff2",
      "manrope-5.3.0-OFL.txt",
      "manrope-5.3.0-latin-ext-wght-normal.woff2",
      "manrope-5.3.0-latin-wght-normal.woff2",
    ]);
    expectOk(await UpdateDesign(withFont(null)), "UpdateDesign");
    expect(designFileNames("fonts")).to.deep.equal(["brand.woff2"]);
    expect(readDesignFile("fonts/brand.woff2")).to.equal("the author's");
  });

  it("writes nothing when a file cannot be downloaded, and says which", async () => {
    serveFonts((url) =>
      url.endsWith("latin-wght-italic.woff2")
        ? new Response("", { status: 503 })
        : new Response(new Uint8Array(WOFF2)),
    );
    const result = await UpdateDesign(withFont(["Inter", "sans-serif"]));
    expect(errorOf(result)).to.deep.equal({
      code: "unsupported",
      detail:
        "Inter: inter-latin-wght-italic.woff2 could not be downloaded from cdn.jsdelivr.net (HTTP 503). Update the design again once the network is back, or pick another font",
    });
    expect(designFileNames()).to.deep.equal([]);
  });

  it("refuses a download that is not a font, or a license that is not the OFL", async () => {
    serveFonts(() => new Response("<html>not found</html>"));
    const notAFont = await UpdateDesign(withFont(["Inter", "sans-serif"]));
    expect(errorOf(notAFont)).to.have.property("code", "unsupported");
    expect(
      !notAFont.ok && "detail" in notAFont.error && notAFont.error.detail,
    ).to.contain("is not a WOFF2 font");
    serveFonts(
      (url) =>
        new Response(
          url.endsWith("/LICENSE")
            ? "All rights reserved"
            : new Uint8Array(WOFF2),
        ),
    );
    const notTheOfl = await UpdateDesign(withFont(["Inter", "sans-serif"]));
    expect(
      !notTheOfl.ok && "detail" in notTheOfl.error && notTheOfl.error.detail,
    ).to.contain("is not the SIL Open Font License");
    expect(designFileNames()).to.deep.equal([]);
  });

  it("answers stale when design/ changes while a font downloads, and keeps that change", async () => {
    const edited = '{ "brand": { "name": "Edited meanwhile" } }\n';
    serveFonts((url) => {
      writeDesignFile("theme.json", edited);
      return new Response(
        url.endsWith("/LICENSE") ? LICENSE : new Uint8Array(WOFF2),
      );
    });
    const { version } = expectOk(await GetDesign(), "GetDesign");
    const result = await UpdateDesign(withFont(["Inter", "sans-serif"]), {
      expectedVersion: version,
    });
    expect(errorOf(result)).to.have.property("code", "stale");
    expect(readDesignFile("theme.json")).to.equal(edited);
    expect(designFileNames("fonts")).to.deep.equal([]);
  });
});
