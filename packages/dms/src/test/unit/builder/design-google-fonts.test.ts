import { expect } from "chai";
import { GetDesign, UpdateDesign } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  designFileNames,
  readDesignFile,
  writeDesignFile,
} from "./helpers/design-harness";
import {
  FRAUNCES,
  GSTATIC,
  googleRequests,
  headingFont,
  OFL,
  refusalOf,
  serveGoogle,
  stylesheet,
  WOFF2,
  withDesignFixture,
} from "./helpers/google-fonts-fake";

describe("fonts a design fetches from Google Fonts", function () {
  withDesignFixture.call(this);

  it("hosts a Google Fonts family a heading token names first: its Latin upright faces at the DMS weights, from fonts.gstatic.com, with its OFL, and the headings read it", async () => {
    serveGoogle(FRAUNCES);
    expectOk(
      await UpdateDesign(headingFont(["Fraunces", "Georgia", "serif"])),
      "UpdateDesign",
    );
    expect(designFileNames("fonts")).to.deep.equal([
      "fraunces-OFL.txt",
      "fraunces-latin-400-700-normal.woff2",
      "fraunces-latin-ext-400-700-normal.woff2",
    ]);
    expect(readDesignFile("fonts/fraunces-OFL.txt")).to.equal(OFL);
    const css = googleRequests().find(({ url }) =>
      url.startsWith("https://fonts.googleapis.com/"),
    );
    expect(css?.url).to.equal(
      "https://fonts.googleapis.com/css2?family=Fraunces:wght@400;500;600;700&display=swap",
    );
    expect(css?.userAgent).to.match(/Chrome\//u);
    expect(googleRequests().map(({ url }) => url)).to.not.include(
      `${GSTATIC}/fraunces/v38/vietnamese.woff2`,
    );
    const { compiled } = expectOk(await GetDesign(), "GetDesign");
    expect(compiled.values.light["--font-heading"]).to.equal(
      '"Fraunces", "Georgia", serif',
    );
  });

  it("hosts the faces Google Fonts serves from its kit URLs, as it does for some answers", async () => {
    const kit = (subset: string) =>
      `https://fonts.gstatic.com/l/font?kit=6NVU8Fy${subset}&skey=2eca4ab215eafb9c&v=v38`;
    const faces = ["latin-ext", "latin"].map((subset) => ({
      subset,
      weight: 400,
      url: kit(subset),
    }));
    serveGoogle(new Map([["Fraunces", stylesheet("Fraunces", faces)]]));
    expectOk(
      await UpdateDesign(headingFont(["Fraunces", "serif"])),
      "UpdateDesign",
    );
    expect(designFileNames("fonts")).to.deep.equal([
      "fraunces-OFL.txt",
      "fraunces-latin-400-normal.woff2",
      "fraunces-latin-ext-400-normal.woff2",
    ]);
    expect(googleRequests().map(({ url }) => url)).to.include(kit("latin"));
  });

  it("keeps one file per weight of a family that has no variable file", async () => {
    const faces = [400, 700].map((weight) => ({
      subset: "latin",
      weight,
      url: `${GSTATIC}/abril/v1/${weight}.woff2`,
    }));
    serveGoogle(
      new Map([["Abril Fatface", stylesheet("Abril Fatface", faces)]]),
    );
    expectOk(
      await UpdateDesign(headingFont(["Abril Fatface", "serif"])),
      "UpdateDesign",
    );
    expect(designFileNames("fonts")).to.deep.equal([
      "abril-fatface-OFL.txt",
      "abril-fatface-latin-400-normal.woff2",
      "abril-fatface-latin-700-normal.woff2",
    ]);
    expect(
      googleRequests()
        .map(({ url }) => url)
        .join(" "),
    ).to.contain("family=Abril+Fatface:");
  });

  it("removes a fetched family's files once no token names it first, and leaves the author's own", async () => {
    serveGoogle(FRAUNCES);
    writeDesignFile("fonts/brand.woff2", "the author's");
    expectOk(
      await UpdateDesign(headingFont(["Fraunces", "serif"])),
      "UpdateDesign",
    );
    expectOk(await UpdateDesign(headingFont(null)), "UpdateDesign");
    expect(designFileNames("fonts")).to.deep.equal(["brand.woff2"]);
  });

  it("keeps font files the author named as the builder does, when the update drops no family of theirs", async () => {
    const names = ["acme-sans-OFL.txt", "acme-sans-latin-400-normal.woff2"];
    for (const name of names) writeDesignFile(`fonts/${name}`, "the author's");
    serveGoogle(FRAUNCES);
    expectOk(
      await UpdateDesign(headingFont(["Fraunces", "serif"])),
      "UpdateDesign",
    );
    expectOk(await UpdateDesign(headingFont(null)), "UpdateDesign");
    expect(designFileNames("fonts")).to.deep.equal(names);
  });

  it("keeps the faces of a family the update drops when no license file shows that the builder fetched them", async () => {
    writeDesignFile("fonts/acme-sans-latin-400-normal.woff2", "the author's");
    serveGoogle(new Map());
    expectOk(
      await UpdateDesign(headingFont(["Acme Sans", "serif"])),
      "UpdateDesign",
    );
    expectOk(await UpdateDesign(headingFont(null)), "UpdateDesign");
    expect(designFileNames("fonts")).to.deep.equal([
      "acme-sans-latin-400-normal.woff2",
    ]);
  });
});

describe("fonts the builder refuses to fetch from Google Fonts", function () {
  withDesignFixture.call(this);

  it("refuses a family name that is not letters, digits and single spaces before any request, and writes nothing", async () => {
    serveGoogle(new Map());
    for (const family of [
      'Evil"</style>',
      "../../secrets",
      "Fraunces&family=Inter",
      "Fraunces  Bold",
      " Fraunces",
      "Frauncés",
      "A".repeat(65),
    ]) {
      const result = await UpdateDesign(headingFont([family, "serif"]));
      expect(refusalOf(result), family).to.contain(
        "is not a family the builder fetches from Google Fonts",
      );
    }
    expect(googleRequests()).to.deep.equal([]);
    expect(designFileNames()).to.deep.equal([]);
  });

  it("refuses a stylesheet whose face is not an upright WOFF2 file on https://fonts.gstatic.com, and downloads none of its files", async () => {
    for (const url of [
      "http://fonts.gstatic.com/s/fraunces/latin.woff2",
      "https://evil.example/s/fraunces/latin.woff2",
      "https://fonts.gstatic.com.evil.example/latin.woff2",
      "https://user@fonts.gstatic.com/s/fraunces/latin.woff2",
      "https://fonts.gstatic.com:8443/s/fraunces/latin.woff2",
      "data:font/woff2;base64,d09GMg==",
    ]) {
      serveGoogle(
        new Map([
          [
            "Fraunces",
            stylesheet("Fraunces", [{ subset: "latin", weight: 400, url }]),
          ],
        ]),
      );
      const result = await UpdateDesign(headingFont(["Fraunces", "serif"]));
      expect(refusalOf(result), url).to.contain(
        "is not an upright WOFF2 file on https://fonts.gstatic.com",
      );
      expect(googleRequests().map((request) => request.url)).to.not.include(
        url,
      );
    }
    const other = { subset: "latin", weight: 400, family: "Other" };
    serveGoogle(
      new Map([
        [
          "Fraunces",
          stylesheet("Fraunces", [{ ...other, url: `${GSTATIC}/o.woff2` }]),
        ],
      ]),
    );
    expect(
      refusalOf(await UpdateDesign(headingFont(["Fraunces", "serif"]))),
    ).to.contain("is not an upright WOFF2 file");
    expect(designFileNames()).to.deep.equal([]);
  });

  it("refuses a family Google Fonts does not know, or one it cannot reach, and writes nothing", async () => {
    serveGoogle(new Map());
    expect(
      refusalOf(await UpdateDesign(headingFont(["Brand Sans Pro", "serif"]))),
    ).to.equal(
      '"Brand Sans Pro" is not a Google Fonts family, and the builder hosts no other font: name a Google Fonts family, a font the builder hosts or devices carry, or put this one after one of them',
    );
    serveGoogle(new Map(), () => {
      throw new TypeError("fetch failed");
    });
    expect(
      refusalOf(await UpdateDesign(headingFont(["Fraunces", "serif"]))),
    ).to.equal(
      "Fraunces: the Google Fonts stylesheet could not be read (fetch failed). Update the design again once the network is back, or pick another font",
    );
    serveGoogle(FRAUNCES, (url) =>
      url.startsWith("https://raw.githubusercontent.com")
        ? new Response("", { status: 404 })
        : undefined,
    );
    expect(
      refusalOf(await UpdateDesign(headingFont(["Fraunces", "serif"]))),
    ).to.contain("is not under the SIL Open Font License");
    expect(designFileNames()).to.deep.equal([]);
  });

  it("refuses a face file larger than the cap, or that is not WOFF2", async () => {
    serveGoogle(FRAUNCES, (url) =>
      url.endsWith("/latin.woff2")
        ? new Response(new Uint8Array(3 * 1024 * 1024))
        : undefined,
    );
    expect(
      refusalOf(await UpdateDesign(headingFont(["Fraunces", "serif"]))),
    ).to.contain("more than 2097152 bytes");
    serveGoogle(FRAUNCES, (url) =>
      url.endsWith("/latin.woff2") ? new Response("<html>") : undefined,
    );
    expect(
      refusalOf(await UpdateDesign(headingFont(["Fraunces", "serif"]))),
    ).to.contain("is not a WOFF2 font");
    expect(designFileNames()).to.deep.equal([]);
  });
});

describe("fonts that ask nothing of Google Fonts", function () {
  withDesignFixture.call(this);

  it("asks nothing of the network for a font a token already named, a font the builder hosts, or a font the DMS ships", async () => {
    serveGoogle(new Map(), (url) =>
      url.includes("jsdelivr")
        ? new Response(url.endsWith("/LICENSE") ? OFL : new Uint8Array(WOFF2))
        : undefined,
    );
    expectOk(
      await UpdateDesign({
        action: "Use the device's font for the body",
        tokens: {
          base: {
            font: {
              sans: { $type: "fontFamily", $value: ["Geist Mono", "serif"] },
            },
          },
        },
      }),
      "UpdateDesign",
    );
    expectOk(
      await UpdateDesign(headingFont(["Inter", "serif"])),
      "UpdateDesign",
    );
    expect(
      googleRequests().filter(({ url }) => !url.includes("jsdelivr")),
    ).to.deep.equal([]);
  });

  it("keeps updating a design that already names a font only devices have", async () => {
    serveGoogle(new Map());
    expectOk(
      await UpdateDesign({
        action: "Round the corners",
        tokens: {
          base: {
            ui: {
              radius: {
                $type: "dimension",
                $value: { value: 0.5, unit: "rem" },
              },
            },
          },
        },
      }),
      "UpdateDesign",
    );
    const deviceFont = {
      heading: { $type: "fontFamily", $value: ["Helvetica Neue", "serif"] },
    };
    writeDesignFile(
      "tokens/base.tokens.json",
      readDesignFile("tokens/base.tokens.json").replace(
        /^\{/u,
        `{ "font": ${JSON.stringify(deviceFont)},`,
      ),
    );
    expectOk(
      await UpdateDesign({
        action: "Name the brand",
        theme: { brand: { name: "Maison Ocre" } },
      }),
      "UpdateDesign",
    );
    expect(googleRequests()).to.deep.equal([]);
  });
});
