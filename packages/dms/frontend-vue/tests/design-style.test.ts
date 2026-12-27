import {
  compileDesign,
  type DesignSource,
  dmsDefaultDesign,
  parseDesign,
} from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import { designHealth } from "../layers/dms-ui/app/entries/utils/designHealth";
import type {
  DesignDocument,
  DesignJsonObject,
} from "../layers/dms-ui/app/entries/utils/designSystem";
import { advancedTokens } from "../layers/dms-ui/app/entries/utils/designSystemView";
import { patchOf } from "../layers/dms-ui/app/entries/utils/designSystemEdits";
import {
  BORDER_WIDTH_PATH,
  borderWidth,
  DARK_SIDEBAR_TOKENS,
  leftoverSidebarTokens,
  sidebarScheme,
} from "../layers/dms-ui/app/entries/utils/designStyle";
import { mergeGroup } from "./helpers/mockup-design-values";

const EMPTY: DesignDocument = {
  theme: {},
  tokens: { base: {}, light: {}, dark: {} },
};

function written(
  document: DesignDocument,
  change: Parameters<typeof patchOf>[0],
): DesignDocument {
  const { tokens } = patchOf(change);
  return {
    ...document,
    tokens: {
      base: mergeGroup(document.tokens.base, tokens?.base),
      light: mergeGroup(document.tokens.light, tokens?.light),
      dark: mergeGroup(document.tokens.dark, tokens?.dark),
    },
  };
}

const colour = (value: string) => ({ $type: "color", $value: value });

describe("the scheme of the sidebar", () => {
  it("reads page for a design with no dms.sidebar token, and dark once the dark change is written (fails when the read ignores the tokens or a scheme change writes another set)", () => {
    expect(sidebarScheme(EMPTY)).toBe("page");
    const dark = written(EMPTY, { kind: "sidebar-scheme", scheme: "dark" });
    expect(sidebarScheme(dark)).toBe("dark");
    expect(
      sidebarScheme(written(dark, { kind: "sidebar-scheme", scheme: "page" })),
    ).toBe("page");
  });

  it("reads neither for a set that is not exactly the dark one (fails when one differing value, an extra token or a token in light still reads dark)", () => {
    const dark = written(EMPTY, { kind: "sidebar-scheme", scheme: "dark" });
    const base = (change: DesignJsonObject): DesignDocument => ({
      ...dark,
      tokens: { ...dark.tokens, base: mergeGroup(dark.tokens.base, change) },
    });

    expect(
      sidebarScheme(
        base({ dms: { sidebar: { bg: colour("{color.neutral.700}") } } }),
      ),
    ).toBeUndefined();
    expect(
      sidebarScheme(
        base({
          dms: { sidebar: { "active-fill": colour("{color.neutral.1}") } },
        }),
      ),
    ).toBeUndefined();
    expect(
      sidebarScheme({
        ...dark,
        tokens: {
          ...dark.tokens,
          light: { dms: { sidebar: { bg: colour("{color.neutral.900}") } } },
        },
      }),
    ).toBeUndefined();
    expect(
      sidebarScheme({
        ...EMPTY,
        tokens: {
          ...EMPTY.tokens,
          dark: { dms: { sidebar: { hover: colour("{color.neutral.700}") } } },
        },
      }),
    ).toBeUndefined();
  });

  it("writes the table to base and removes dms.sidebar from light and dark, and page removes it from all three (fails when a file keeps a sidebar token the scheme replaces)", () => {
    const { tokens: dark } = patchOf({
      kind: "sidebar-scheme",
      scheme: "dark",
    });
    expect(dark?.base).toEqual({
      dms: {
        sidebar: Object.fromEntries(
          Object.entries(DARK_SIDEBAR_TOKENS).map(([name, value]) => [
            name,
            { $type: "color", $value: value },
          ]),
        ),
      },
    });
    expect(dark?.light).toEqual({ dms: { sidebar: null } });
    expect(dark?.dark).toEqual({ dms: { sidebar: null } });

    expect(patchOf({ kind: "sidebar-scheme", scheme: "page" }).tokens).toEqual({
      base: { dms: { sidebar: null } },
      light: { dms: { sidebar: null } },
      dark: { dms: { sidebar: null } },
    });
  });

  it("removes the other base sidebar tokens when it goes dark, so the design reads dark afterwards (fails when a leftover token keeps the control on neither)", () => {
    const withLeftover: DesignDocument = {
      ...EMPTY,
      tokens: {
        ...EMPTY.tokens,
        base: {
          dms: { sidebar: { "active-fill": colour("{color.neutral.1}") } },
        },
      },
    };
    const leftover = leftoverSidebarTokens(withLeftover);

    expect(leftover).toEqual(["active-fill"]);
    expect(
      sidebarScheme(
        written(withLeftover, {
          kind: "sidebar-scheme",
          scheme: "dark",
          leftover,
        }),
      ),
    ).toBe("dark");
  });
});

describe("the width of the borders", () => {
  const withThin = (thin: DesignJsonObject): DesignDocument => ({
    ...EMPTY,
    tokens: { ...EMPTY.tokens, base: { "border-width": { thin } } },
  });

  it("reads 1 px for a design with no token, the px of its own, and nothing for another unit (fails when a token in rem reads as px, or an absent token reads as unset)", () => {
    expect(borderWidth(EMPTY)).toBe(1);
    expect(
      borderWidth(
        withThin({ $type: "dimension", $value: { value: 3, unit: "px" } }),
      ),
    ).toBe(3);
    expect(
      borderWidth(
        withThin({ $type: "dimension", $value: { value: 0.125, unit: "rem" } }),
      ),
    ).toBeUndefined();
  });

  it("writes one px token under border-width.thin in base (fails when the width goes to another path, file or unit)", () => {
    const wide = patchOf({
      kind: "token",
      file: "base",
      path: BORDER_WIDTH_PATH,
      type: "dimension",
      value: { value: 2, unit: "px" },
    });
    expect(wide.tokens?.base).toEqual({
      "border-width": {
        thin: { $type: "dimension", $value: { value: 2, unit: "px" } },
      },
    });
  });
});

const dms = dmsDefaultDesign();

function darkSidebar(active: "tinted" | "solid" | "outline"): DesignSource {
  const { tokens } = patchOf({ kind: "sidebar-scheme", scheme: "dark" });
  const files = new Map(
    Object.entries({
      "theme.json": {
        resolver: "tokens/design.resolver.json",
        components: { nav: { "*": { active } } },
      },
      "tokens/design.resolver.json": {
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
        resolutionOrder: [{ $ref: "#/sets/base" }],
      },
      "tokens/base.tokens.json": tokens?.base ?? {},
    }).map(([file, json]) => [file, JSON.stringify(json)]),
  );
  const source = parseDesign((file) => files.get(file));
  if (!source) throw new Error("the dark sidebar design does not parse");
  return source;
}

describe("the dark sidebar's contrast", () => {
  it.each(["tinted", "solid", "outline"] as const)(
    "leaves the Health panel without a finding over the DMS default, in light and dark, with the %s active item (fails when a step of the table reads below AA on the sidebar's background, surface or field)",
    (active) => {
      const { resolved, increasedContrast } = compileDesign(
        [...dms.sources, darkSidebar(active)],
        dms,
      );
      const values = { ...resolved, increasedContrast };

      expect(
        designHealth({
          values,
          canvasValues: resolved,
          ownInks: new Set(),
          computedInks: undefined,
          issues: [],
          warnings: [],
          colorModes: ["light", "dark"],
          designProblem: undefined,
        }),
      ).toEqual([]);
      expect(resolved.light["--dms-sidebar-bg"]).toBe("#10151a");
      expect(resolved.dark["--dms-sidebar-bg"]).toBe("#10151a");
    },
  );
});

it("writes a sidebar colour set in Advanced under the token the Style section reads, and any other under its group (fails when it is written as dms.sidebar-bg, which compiles to the same variable beside dms.sidebar.bg)", () => {
  const names = ["--dms-sidebar-bg", "--dms-shadow-card", "--ui-bg-muted"];
  const tokens = advancedTokens(
    { document: EMPTY, publicVariables: names.map((name) => ({ name })) },
    { light: {}, dark: {} },
  );
  expect(tokens.map(({ path }) => path)).toEqual([
    "dms.sidebar.bg",
    "dms.shadow-card",
    "ui.bg-muted",
  ]);
});
