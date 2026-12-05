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

const CLAY = {
  colorSpace: "srgb",
  components: [180 / 255, 95 / 255, 60 / 255],
  hex: "#b45f3c",
};

function update(change: Omit<DesignUpdate, "action">): DesignUpdate {
  return { action: "Tune the design system", ...change };
}

function errorOf<T>(result: OpResult<T>): BuilderError | undefined {
  return result.ok ? undefined : result.error;
}

describe("a design/ laid out by hand", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
    writeDesignFile(
      "theme.json",
      `${JSON.stringify({ resolver: "tokens/brand.resolver.json", roles: { primary: "clay" } })}\n`,
    );
    writeDesignFile(
      "tokens/brand.resolver.json",
      `${JSON.stringify({
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "palette.tokens.json" }] } },
        resolutionOrder: [{ $ref: "#/sets/base" }],
      })}\n`,
    );
    writeDesignFile(
      "tokens/palette.tokens.json",
      `${JSON.stringify({
        color: {
          $type: "color",
          clay: Object.fromEntries(
            [
              "50",
              "100",
              "200",
              "300",
              "400",
              "500",
              "600",
              "700",
              "800",
              "900",
              "950",
            ].map((step) => [step, { $value: CLAY }]),
          ),
        },
      })}\n`,
    );
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("reads compiled, and says why the builder cannot write it", async () => {
    const design = expectOk(await GetDesign(), "GetDesign");
    expect(design.exists).to.equal(true);
    expect(design.editable).to.equal(false);
    expect(!design.editable && design.reason).to.contain(
      "tokens/brand.resolver.json",
    );
    expect(design.compiled.colors.primary).to.equal("clay");
    expect(design.compiled.values.light["--color-clay-500"]).to.equal(
      "#b45f3c",
    );
  });

  it("refuses to rewrite it, and leaves its files as they are", async () => {
    const theme = readDesignFile("theme.json");
    const result = await UpdateDesign(
      update({ theme: { roles: { secondary: "teal" } } }),
    );
    expect(errorOf(result)).to.have.property("code", "unsupported");
    expect(readDesignFile("theme.json")).to.equal(theme);
    expect(designFileNames("tokens")).to.deep.equal([
      "brand.resolver.json",
      "palette.tokens.json",
    ]);
  });
});

describe("design/ files theme.json does not name", function () {
  this.timeout(OP_TIMEOUT);

  const VISION = "# Maison Ocre\n\nWritten by hand.\n";
  const BASE_TOKENS = `${JSON.stringify({ space: { $type: "dimension", $value: { value: 4, unit: "px" } } })}\n`;

  afterEach(() => {
    destroyDesignFixture();
  });

  function expectKeptByUpdate(files: Record<string, string>) {
    return async () => {
      const design = expectOk(await GetDesign(), "GetDesign");
      expect(design.editable).to.equal(false);
      for (const file of Object.keys(files)) {
        expect(!design.editable && design.reason).to.contain(file);
      }
      const result = await UpdateDesign(
        update({ theme: { roles: { primary: "violet" } } }),
      );
      expect(errorOf(result)).to.have.property("code", "unsupported");
      for (const [file, text] of Object.entries(files)) {
        expect(readDesignFile(file)).to.equal(text);
      }
    };
  }

  it("keeps a vision and a token file written by hand before theme.json", async () => {
    createDesignFixture();
    writeDesignFile("vision.md", VISION);
    writeDesignFile("tokens/base.tokens.json", BASE_TOKENS);
    await expectKeptByUpdate({
      "vision.md": VISION,
      "tokens/base.tokens.json": BASE_TOKENS,
    })();
    expect(designFileNames()).to.deep.equal(["tokens", "vision.md"]);
  });

  it("keeps a vision theme.json does not name through a change of roles", async () => {
    createDesignFixture();
    const theme = `${JSON.stringify({ roles: { primary: "dms" } })}\n`;
    writeDesignFile("theme.json", theme);
    writeDesignFile("vision.md", VISION);
    await expectKeptByUpdate({ "theme.json": theme, "vision.md": VISION })();
  });
});

describe("a design/ whose resolver is missing", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
    writeDesignFile(
      "theme.json",
      `${JSON.stringify({ resolver: "tokens/design.resolver.json" })}\n`,
    );
    writeDesignFile(
      "tokens/light.tokens.json",
      `${JSON.stringify({ space: { $type: "dimension", $value: { value: 4, unit: "px" } } })}\n`,
    );
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("names the missing resolver when it refuses an update; a check that reads the missing resolver as one listing other files fails it", async () => {
    const result = await UpdateDesign(
      update({ theme: { roles: { primary: "violet" } } }),
    );
    const error = errorOf(result);
    const detail = error?.code === "unsupported" ? error.detail : "";
    expect(detail).to.contain("tokens/design.resolver.json does not exist");
    expect(detail).not.to.contain("other token files");
  });
});
