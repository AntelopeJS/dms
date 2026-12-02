import { createHash } from "node:crypto";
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
  readDesignJson,
  writeDesignFile,
} from "./helpers/design-harness";
import {
  OTHER_PNG,
  PNG_LOGO,
  SVG_LOGO,
  upload,
} from "./helpers/design-logos-harness";

const UNSAFE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="8" height="8"/></svg>';

/** The file the builder names for these bytes in a slot and mode. */
function ownedName(
  slot: string,
  mode: string,
  bytes: Buffer,
  extension: string,
): string {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
  return `${slot}-${mode}-${hash}.${extension}`;
}

function errorOf<T>(result: OpResult<T>): BuilderError | undefined {
  return result.ok ? undefined : result.error;
}

function pointersOf<T>(result: OpResult<T>): string[] {
  return !result.ok && result.error.code === "invalid_config"
    ? result.error.issues.map((issue) => issue.pointer)
    : [];
}

function withLogos(change: Omit<DesignUpdate, "action">): DesignUpdate {
  return { action: "Put the client's logo", ...change };
}

describe("logos a design update writes", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("writes an uploaded logo into design/brand/ under its content's name, and sets it in theme.json", async () => {
    expectOk(
      await UpdateDesign(
        withLogos({
          uploads: [upload("email", "light", PNG_LOGO, "image/png")],
        }),
      ),
      "UpdateDesign",
    );
    const name = ownedName("email", "light", PNG_LOGO, "png");
    expect(designFileNames("brand")).to.deep.equal([name]);
    expect(readDesignJson("theme.json")).to.deep.equal({
      brand: { logo: { email: { light: `brand/${name}` } } },
    });
    const design = expectOk(await GetDesign(), "GetDesign");
    expect(design.editable && design.document.theme).to.deep.equal({
      brand: { logo: { email: { light: `brand/${name}` } } },
    });
  });

  it("writes an SVG sanitized, and warns about what it took out", async () => {
    const result = await UpdateDesign(
      withLogos({
        uploads: [upload("default", "light", UNSAFE_SVG, "image/svg+xml")],
      }),
    );
    expectOk(result, "UpdateDesign");
    expect(
      result.ok && result.warnings?.map((warning) => warning.code),
    ).to.deep.equal(["svg_sanitized"]);
    const [file] = designFileNames("brand");
    expect(readDesignFile(`brand/${file ?? ""}`)).not.to.contain("<script");
  });

  it("deletes the file of a logo it replaces, and keeps the brand name when the logo goes", async () => {
    expectOk(
      await UpdateDesign(
        withLogos({
          theme: { brand: { name: "Maison Ocre" } },
          uploads: [upload("email", "light", PNG_LOGO, "image/png")],
        }),
      ),
      "UpdateDesign",
    );
    expectOk(
      await UpdateDesign(
        withLogos({
          uploads: [upload("email", "light", OTHER_PNG, "image/png")],
        }),
      ),
      "UpdateDesign",
    );
    expect(designFileNames("brand")).to.deep.equal([
      ownedName("email", "light", OTHER_PNG, "png"),
    ]);
    expectOk(
      await UpdateDesign(withLogos({ theme: { brand: { logo: null } } })),
      "UpdateDesign",
    );
    expect(designFileNames()).to.deep.equal(["theme.json"]);
    expect(readDesignJson("theme.json")).to.deep.equal({
      brand: { name: "Maison Ocre" },
    });
  });

  it("refuses an e-mail logo that is not a PNG or a JPEG and a path to no file, and writes nothing", async () => {
    const result = await UpdateDesign(
      withLogos({
        theme: { brand: { logo: { default: { light: "brand/gone.svg" } } } },
        uploads: [upload("email", "light", SVG_LOGO, "image/svg+xml")],
      }),
    );
    expect(errorOf(result)).to.have.property("code", "invalid_config");
    expect(pointersOf(result)).to.have.members([
      "/uploads/0",
      "/theme/brand/logo/default/light",
    ]);
    expect(designFileNames()).to.deep.equal([]);
  });

  it("writes the logos with the tokens in one batch: a token that does not compile writes no logo", async () => {
    const result = await UpdateDesign(
      withLogos({
        tokens: {
          light: { ui: { radius: { $type: "dimension", $value: "8px" } } },
        },
        uploads: [upload("email", "light", PNG_LOGO, "image/png")],
      }),
    );
    expect(errorOf(result)).to.have.property("code", "invalid_config");
    expect(designFileNames()).to.deep.equal([]);
  });

  it("leaves the logos alone when the update does not touch them, even one whose file is gone", async () => {
    writeDesignFile(
      "theme.json",
      `${JSON.stringify({ brand: { logo: { default: { light: "brand/gone.svg" } } } })}\n`,
    );
    const updated = await UpdateDesign({
      action: "Use violet",
      theme: { roles: { primary: "violet" } },
    });
    expect(expectOk(updated, "UpdateDesign").colors.primary).to.equal("violet");
    expect(readDesignJson("theme.json")).to.deep.equal({
      brand: { logo: { default: { light: "brand/gone.svg" } } },
      roles: { primary: "violet" },
    });
  });
});
