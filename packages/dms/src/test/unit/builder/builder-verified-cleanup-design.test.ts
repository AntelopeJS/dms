import { ImplementInterface } from "@antelopejs/interface-core";
import * as pageInterface from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { z } from "zod";
import * as pageImpl from "../../../implementations/dms/page";
import {
  AddBlock,
  CreateCategory,
  CreatePage,
  UpdateDesign,
} from "../../../implementations/dms-builder";
import {
  cellDisplayIssues,
  cellDisplayRefusal,
} from "../../../implementations/dms-builder/engine/cell-displays";
import {
  DESIGN_UPDATE_INPUT,
  designUpdateArgs,
} from "../../../implementations/dms-builder/engine/design-input";
import { jsonPointer } from "../../../mockup";
import { jsonPointer as utilJsonPointer } from "../../../utils/json-pointer";
import { createFixture, destroyFixture, expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignJson,
} from "./helpers/design-harness";
import { migrate, reasonOf } from "./helpers/theme-migration";
import { compiledDesign } from "./helpers/theme-migration-oracle";

const ColorTokenSchema = z.object({
  $value: z.object({
    hex: z.string().optional(),
    alpha: z.number().optional(),
  }),
});

const BaseTokensSchema = z.object({
  c: z.object({
    frac: ColorTokenSchema,
    rgba: ColorTokenSchema,
  }),
});

describe("[unit] builder verified cleanup: design migration colors (s02-r01)", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(pageInterface, pageImpl);
  });

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("migrates hex, named, rgb/rgba, hsl, oklch, oklab, and shadow colors with accurate hex fallbacks", async () => {
    const css = [
      ":root {",
      "  --c-hex: #0f8;",
      "  --c-alpha: #10b98180;",
      "  --c-named: transparent;",
      "  --c-rgba: rgba(16, 185, 129, 0.5);",
      "  --c-modern: rgb(50% 100% 0% / 25%);",
      "  --c-frac: rgb(100.499999, 200.6, 0);",
      "  --c-hsl: hsl(-30 50% 40% / 80%);",
      "  --c-oklch: oklch(60% 50% 250deg / 0.4);",
      "  --c-oklab: oklab(0.5 -25% 50%);",
      "  --card-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.25);",
      "}",
      "",
    ].join("\n");

    const report = await migrate(css);
    expect(report.moved.map(({ what }) => what)).to.have.lengthOf(10);

    const { resolved } = compiledDesign();
    expect(resolved.light["--c-hex"]).to.equal("#00ff88");
    expect(resolved.light["--c-named"]).to.equal("rgba(0, 0, 0, 0)");
    expect(resolved.light["--c-frac"]).to.equal("#64c900");
    expect(resolved.light["--card-shadow"]).to.include("inset");

    const base = BaseTokensSchema.parse(
      readDesignJson("tokens/base.tokens.json"),
    );
    expect(base.c.frac.$value.hex).to.equal("#64c900");
    expect(base.c.rgba.$value.hex).to.equal("#10b981");
    expect(base.c.rgba.$value.alpha).to.be.closeTo(0.5, 1e-6);
  });

  it("keeps out-of-range rgb channels and out-of-range alpha in the theme layer", async () => {
    const css = [
      ":root {",
      "  --bad-rgb: rgb(300, 0, 0);",
      "  --bad-neg: rgb(-1, 0, 0);",
      "  --bad-pct: rgb(110%, 0%, 0%);",
      "  --bad-alpha: rgba(10, 20, 30, 1.5);",
      "  --bad-hsl-alpha: hsl(210 40% 98% / 150%);",
      "}",
      "",
    ].join("\n");

    const report = await migrate(css);
    expect(report.moved).to.deep.equal([]);
    for (const name of [
      "--bad-rgb",
      "--bad-neg",
      "--bad-pct",
      "--bad-alpha",
      "--bad-hsl-alpha",
    ]) {
      expect(reasonOf(report, `:root { ${name} }`)).to.include(
        "no value of a token type",
      );
    }
  });
});

describe("[unit] builder verified cleanup: design JSON schema (s02-r12)", () => {
  it("parses nested JSON payloads in theme.components and tokens and rejects non-JSON values", () => {
    const parsed = DESIGN_UPDATE_INPUT.parse({
      action: "Tune card tokens",
      theme: {
        components: {
          card: {
            radius: 8,
            dense: true,
            shadow: null,
            nested: ["a", { deep: 1 }],
          },
        },
      },
      tokens: {
        base: {
          spacing: {
            sm: { $type: "dimension", $value: { value: 4, unit: "px" } },
          },
        },
      },
      expectedVersion: "v1",
    });
    const [update, opts] = designUpdateArgs(parsed);
    expect(opts).to.deep.equal({ expectedVersion: "v1" });
    expect(update.theme).to.deep.equal({
      components: {
        card: {
          radius: 8,
          dense: true,
          shadow: null,
          nested: ["a", { deep: 1 }],
        },
      },
    });
    expect(
      DESIGN_UPDATE_INPUT.safeParse({
        action: "Bad token",
        tokens: { base: { fn: () => "invalid" } },
      }).success,
    ).to.equal(false);

    const schema = z.toJSONSchema(DESIGN_UPDATE_INPUT);
    expect(schema).to.be.an("object");
    expect(schema.properties).to.have.property("tokens");
    expect(schema.properties).to.have.property("theme");
  });
});

describe("[unit] builder verified cleanup: JSON pointer escaping & pointerOf (s02-r48, s02-r61)", function () {
  this.timeout(OP_TIMEOUT);

  it("shares RFC 6901 jsonPointer across mockup, design issues, and request targets", async () => {
    expect(jsonPointer).to.equal(utilJsonPointer);
    expect(jsonPointer([])).to.equal("");
    expect(jsonPointer(["a/b", "c~d", "e~1/f", 0])).to.equal(
      "/a~1b/c~0d/e~01~1f/0",
    );

    createFixture();
    try {
      const designRefusal = await UpdateDesign({
        action: "Invalid token path",
        tokens: {
          base: {
            color: {
              "brand/a~b": { $type: "color", $value: "not-a-color" },
            },
          },
        },
      });
      expect(designRefusal.ok).to.equal(false);
      if (!designRefusal.ok && designRefusal.error.code === "invalid_config") {
        expect(
          designRefusal.error.issues.some((issue) =>
            issue.pointer.includes("/color/brand~1a~0b"),
          ),
        ).to.equal(true);
      }

      expectOk(
        await CreateCategory({ name: "shop", displayName: "Shop" }),
        "CreateCategory",
      );
      expectOk(
        await CreatePage({
          name: "links",
          displayName: "Links",
          category: "pages.shop",
        }),
        "CreatePage",
      );
      const blockRefusal = await AddBlock({
        page: "/shop/links",
        name: "card",
        type: "KpiCard",
        config: {
          title: "Links",
          "group/1~a": { to: "javascript:alert(1)" },
        },
      });
      expect(blockRefusal.ok).to.equal(false);
      if (!blockRefusal.ok && blockRefusal.error.code === "invalid_config") {
        expect(
          blockRefusal.error.issues.some(
            (issue) => issue.pointer === "/config/group~11~0a/to",
          ),
        ).to.equal(true);
      }
    } finally {
      destroyFixture();
    }
  });

  it("formats nested option pointers in cellDisplayIssues and UpdateDesign validation", async () => {
    const unknownDisplay = cellDisplayIssues({ type: "nonexistent" });
    expect(unknownDisplay).to.have.lengthOf(1);
    expect(unknownDisplay[0]?.path).to.equal("/type");

    const badOption = cellDisplayIssues({
      type: "identity",
      options: {
        badges: [{ field: "status", label: "Active", tone: "not-a-tone" }],
      },
    });
    expect(badOption).to.have.lengthOf(1);
    expect(badOption[0]?.path).to.equal("/options/badges/0/tone");
    expect(
      cellDisplayRefusal({
        type: "identity",
        options: {
          badges: [{ field: "status", label: "Active", tone: "not-a-tone" }],
        },
      }),
    ).to.include("options.badges.0.tone:");

    createFixture();
    try {
      const refused = await UpdateDesign({
        action: "",
        tokens: { base: { bad: Number.NaN } },
      });
      expect(refused.ok).to.equal(false);
      if (!refused.ok && refused.error.code === "invalid_config") {
        const pointers = refused.error.issues.map((issue) => issue.pointer);
        expect(pointers).to.include("/action");
        expect(pointers).to.include("/tokens/base/bad");
      }
    } finally {
      destroyFixture();
    }
  });
});
