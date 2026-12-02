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
  isDesignLink,
  linkDesignFile,
  OP_TIMEOUT,
  readDesignFile,
  readDesignJson,
  writeDesignFile,
} from "./helpers/design-harness";
import { offContractDesignUpdate } from "./helpers/off-contract";

const DMS_ROLES = {
  primary: "dms",
  secondary: "violet",
  success: "emerald",
  info: "cyan",
  warning: "amber",
  error: "red",
  neutral: "neutral",
};

const REM_HALF = {
  $type: "dimension",
  $value: { value: 0.5, unit: "rem" },
};

const CLAY = {
  colorSpace: "srgb",
  components: [180 / 255, 95 / 255, 60 / 255],
  hex: "#b45f3c",
};

const TOKEN_FILES = [
  "base.tokens.json",
  "dark.tokens.json",
  "design.resolver.json",
  "light.tokens.json",
];

function update(change: Omit<DesignUpdate, "action">): DesignUpdate {
  return { action: "Tune the design system", ...change };
}

function errorOf<T>(result: OpResult<T>): BuilderError | undefined {
  return result.ok ? undefined : result.error;
}

describe("a project without design/", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("reads the DMS default design system instead of answering not_found", async () => {
    const design = expectOk(await GetDesign(), "GetDesign");
    expect(design.exists).to.equal(false);
    expect(design.editable && design.document).to.deep.equal({
      theme: {},
      tokens: { base: {}, light: {}, dark: {} },
    });
    expect(design.compiled.colors).to.deep.equal(DMS_ROLES);
    expect(design.compiled.inputRoles).to.deep.equal({
      assistant: "secondary",
    });
    expect(design.compiled.values.light["--ui-bg"]).to.equal("#ffffff");
    expect(design.compiled.values.dark["--ui-bg"]).to.equal("#10151a");
    expect(designFileNames()).to.deep.equal([]);
  });

  it("creates theme.json alone on its first update, with no token file", async () => {
    const updated = expectOk(
      await UpdateDesign(update({ theme: { roles: { primary: "violet" } } })),
      "UpdateDesign",
    );
    expect(updated.colors).to.deep.equal({ ...DMS_ROLES, primary: "violet" });
    expect(designFileNames()).to.deep.equal(["theme.json"]);
    expect(readDesignJson("theme.json")).to.deep.equal({
      roles: { primary: "violet" },
    });
    const design = expectOk(await GetDesign(), "GetDesign");
    expect(design.exists).to.equal(true);
    expect(design.version).to.equal(updated.version);
    expect(design.compiled.colors.primary).to.equal("violet");
  });
});

describe("updating the tokens of design/", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("writes the token files and their resolver, and answers the values it changed", async () => {
    const updated = expectOk(
      await UpdateDesign(
        update({ tokens: { light: { ui: { radius: REM_HALF } } } }),
      ),
      "UpdateDesign",
    );
    expect(designFileNames("tokens")).to.deep.equal(TOKEN_FILES);
    expect(readDesignJson("theme.json")).to.deep.equal({
      resolver: "tokens/design.resolver.json",
    });
    expect(readDesignJson("tokens/light.tokens.json")).to.deep.equal({
      ui: { radius: REM_HALF },
    });
    expect(updated.changed.light).to.include({
      "--ui-radius": "0.5rem",
      "--radius-md": "calc(0.5rem * 1.5)",
    });
    expect(updated.changed.dark).to.deep.equal({});
    const design = expectOk(await GetDesign(), "GetDesign");
    expect(design.editable && design.document.tokens.light).to.deep.equal({
      ui: { radius: REM_HALF },
    });
    expect(design.compiled.values.light["--ui-radius"]).to.equal("0.5rem");
  });

  it("replaces a token's value whole and keeps its type: a color keeps no component of the one before", async () => {
    expectOk(
      await UpdateDesign(
        update({
          tokens: {
            base: {
              ui: {
                bg: {
                  $type: "color",
                  $value: {
                    colorSpace: "srgb",
                    components: [1, 0, 0],
                    alpha: 0.5,
                  },
                },
              },
            },
          },
        }),
      ),
      "UpdateDesign",
    );
    const updated = expectOk(
      await UpdateDesign(
        update({
          tokens: {
            base: {
              ui: {
                bg: { $value: { colorSpace: "srgb", components: [0, 0, 1] } },
              },
            },
          },
        }),
      ),
      "UpdateDesign",
    );
    expect(readDesignJson("tokens/base.tokens.json")).to.deep.equal({
      ui: {
        bg: {
          $type: "color",
          $value: { colorSpace: "srgb", components: [0, 0, 1] },
        },
      },
    });
    expect(updated.changed.light["--ui-bg"]).to.equal("#0000ff");
  });

  it("removes a token with null, and the token files with the last token", async () => {
    expectOk(
      await UpdateDesign(
        update({
          theme: { roles: { primary: "violet" } },
          tokens: { light: { ui: { radius: REM_HALF } } },
        }),
      ),
      "UpdateDesign",
    );
    const updated = expectOk(
      await UpdateDesign(
        update({ tokens: { light: { ui: { radius: null } } } }),
      ),
      "UpdateDesign",
    );
    expect(updated.changed.light["--ui-radius"]).to.equal("calc(0.5rem / 1.5)");
    expect(designFileNames()).to.deep.equal(["theme.json"]);
    expect(readDesignJson("theme.json")).to.deep.equal({
      roles: { primary: "violet" },
    });
  });

  it("writes the vision beside theme.json, and removes both with null", async () => {
    expectOk(
      await UpdateDesign(update({ vision: "# Maison Ocre\n\nWarm clay.\n" })),
      "UpdateDesign",
    );
    expect(readDesignFile("vision.md")).to.equal(
      "# Maison Ocre\n\nWarm clay.\n",
    );
    expect(readDesignJson("theme.json")).to.deep.equal({ vision: "vision.md" });
    const design = expectOk(await GetDesign(), "GetDesign");
    expect(design.editable && design.document.vision).to.equal(
      "# Maison Ocre\n\nWarm clay.\n",
    );
    expectOk(await UpdateDesign(update({ vision: null })), "UpdateDesign");
    expect(designFileNames()).to.deep.equal(["theme.json"]);
    expect(readDesignJson("theme.json")).to.deep.equal({});
  });
});

describe("the version of design/", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("answers stale for a version older than the files, and keeps the change made since", async () => {
    const { version } = expectOk(await GetDesign(), "GetDesign");
    writeDesignFile("theme.json", '{ "brand": { "name": "Edited" } }\n');
    const result = await UpdateDesign(
      update({ theme: { roles: { primary: "violet" } } }),
      { expectedVersion: version },
    );
    const current = expectOk(await GetDesign(), "GetDesign");
    expect(errorOf(result)).to.deep.include({
      code: "stale",
      currentVersion: current.version,
    });
    expect(readDesignFile("theme.json")).to.equal(
      '{ "brand": { "name": "Edited" } }\n',
    );
  });

  it("takes the version an update answered for the next update", async () => {
    const first = expectOk(
      await UpdateDesign(update({ theme: { roles: { primary: "violet" } } })),
      "UpdateDesign",
    );
    const second = await UpdateDesign(
      update({ theme: { roles: { secondary: "teal" } } }),
      { expectedVersion: first.version },
    );
    expect(expectOk(second, "UpdateDesign").colors).to.deep.include({
      primary: "violet",
      secondary: "teal",
    });
  });
});

describe("design updates the builder refuses", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("refuses an update that names no action, and writes nothing", async () => {
    for (const action of ["", "   ", "Two\nlines"]) {
      const result = await UpdateDesign({
        action,
        theme: { roles: { primary: "violet" } },
      });
      expect(errorOf(result), JSON.stringify(action)).to.deep.include({
        code: "invalid_config",
      });
    }
    expect(designFileNames()).to.deep.equal([]);
  });

  it("refuses what an HTTP caller sends outside the contract, rather than failing", async () => {
    for (const sent of [
      { action: "Recolor", theme: "violet" },
      { theme: { roles: { primary: "violet" } } },
      { action: "Recolor", tokens: { contrast: {} } },
      { action: "Recolor", colors: { primary: "violet" } },
      "violet",
    ]) {
      const result = await UpdateDesign(offContractDesignUpdate(sent));
      expect(errorOf(result), JSON.stringify(sent)).to.deep.include({
        code: "invalid_config",
      });
    }
    expect(designFileNames()).to.deep.equal([]);
  });

  it("refuses a theme that names the files the builder writes", async () => {
    for (const field of ["vision", "resolver"]) {
      const result = await UpdateDesign(
        update({ theme: { [field]: "elsewhere.json" } }),
      );
      expect(errorOf(result)).to.deep.equal({
        code: "invalid_config",
        issues: [
          {
            pointer: `/theme/${field}`,
            message: `theme.json ${field} is the builder's to write: send the ${field === "vision" ? "text as `vision`" : "tokens as `tokens`"}`,
          },
        ],
      });
    }
    expect(designFileNames()).to.deep.equal([]);
  });

  it("refuses a design that does not compile, names the file and the token, and writes nothing", async () => {
    const result = await UpdateDesign(
      update({
        tokens: {
          light: { ui: { radius: { $type: "dimension", $value: "8px" } } },
        },
      }),
    );
    expect(errorOf(result)).to.have.property("code", "invalid_config");
    expect(
      !result.ok &&
        result.error.code === "invalid_config" &&
        result.error.issues.map((issue) => issue.pointer),
    ).to.include("design/tokens/light.tokens.json#/ui/radius/$value");
    expect(designFileNames()).to.deep.equal([]);
  });

  it("refuses a value that would leave its declaration or a path that would leave design/", async () => {
    const refused: Omit<DesignUpdate, "action">[] = [
      {
        tokens: {
          base: { ui: { bg: { $type: "color", $value: "#fff;}*{" } } },
        },
      },
      {
        tokens: {
          base: {
            ui: {
              radius: {
                $type: "dimension",
                $value: { value: "1rem;}", unit: "rem" },
              },
            },
          },
        },
      },
      { tokens: { base: { ui: { bg: { $type: "typography", $value: {} } } } } },
      {
        theme: {
          brand: { logo: { default: { light: "brand/../../src/index.ts" } } },
        },
      },
      {
        theme: {
          brand: { logo: { default: { light: "brand/%2e%2e/secret.svg" } } },
        },
      },
      { theme: { brand: { logo: { email: { light: "brand/logo.svg" } } } } },
    ];
    for (const change of refused) {
      const result = await UpdateDesign(update(change));
      expect(errorOf(result), JSON.stringify(change)).to.deep.include({
        code: "invalid_config",
      });
    }
    expect(designFileNames()).to.deep.equal([]);
  });
});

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

describe("a design/ that does not read", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("answers invalid_config naming the file, for a theme.json that is not JSON", async () => {
    writeDesignFile("theme.json", "{ roles: ");
    const result = await GetDesign();
    expect(errorOf(result)).to.have.property("code", "invalid_config");
    expect(
      !result.ok &&
        result.error.code === "invalid_config" &&
        result.error.issues.map((issue) => issue.pointer),
    ).to.deep.equal(["design/theme.json"]);
  });

  it("refuses a theme.json that links out of design/, and leaves the file it points at alone", async () => {
    writeDesignFile(
      "../outside.json",
      '{ "roles": { "primary": "violet" } }\n',
    );
    linkDesignFile("theme.json", "../outside.json");
    expect(errorOf(await GetDesign())).to.have.property(
      "code",
      "invalid_config",
    );
    const result = await UpdateDesign(
      update({ theme: { roles: { secondary: "teal" } } }),
    );
    expect(errorOf(result)).to.deep.equal({
      code: "invalid_config",
      issues: [
        {
          pointer: "design/theme.json",
          message: "leads out of the design directory through a link",
        },
      ],
    });
    expect(isDesignLink("theme.json")).to.equal(true);
    expect(readDesignFile("../outside.json")).to.equal(
      '{ "roles": { "primary": "violet" } }\n',
    );
  });

  it("repairs a design that does not compile through an update that fixes it", async () => {
    writeDesignFile(
      "theme.json",
      '{ "roles": { "primary": "Not A Palette" } }\n',
    );
    expect(errorOf(await GetDesign())).to.have.property(
      "code",
      "invalid_config",
    );
    const repaired = await UpdateDesign(
      update({ theme: { roles: { primary: "violet" } } }),
    );
    expect(expectOk(repaired, "UpdateDesign").colors.primary).to.equal(
      "violet",
    );
  });
});
