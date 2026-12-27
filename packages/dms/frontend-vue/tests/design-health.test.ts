import {
  compileDesign,
  type DesignSource,
  dmsDefaultDesign,
  parseDesign,
} from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import {
  designHealth,
  type HealthFinding,
  type HealthInput,
  healthCount,
  healthPlace,
  resolvedColour,
  roleFindings,
} from "../layers/dms-ui/app/entries/utils/designHealth";
import type { CompiledValues } from "../layers/dms-ui/app/entries/utils/designSystem";

const dmsDefault = dmsDefaultDesign();

function compiled(project?: DesignSource): CompiledValues {
  const { resolved, increasedContrast } = compileDesign(
    project ? [...dmsDefault.sources, project] : dmsDefault.sources,
    dmsDefault,
  );
  return { ...resolved, increasedContrast };
}

const COMPILED_DMS_DEFAULT = compiled();

const color = (hex: string) => ({
  $type: "color",
  $value: {
    colorSpace: "srgb",
    components: [1, 3, 5].map(
      (at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255,
    ),
    hex,
  },
});

/** Lime primary, its label set by the project, and an increased contrast that darkens the fill under it. */
function limeWithDarkerFillAtIncreasedContrast(): DesignSource {
  const files = new Map(
    Object.entries({
      "theme.json": {
        resolver: "tokens/design.resolver.json",
        roles: { primary: "lime" },
      },
      "tokens/design.resolver.json": {
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
        modifiers: {
          contrast: {
            default: "normal",
            contexts: {
              normal: [],
              increased: [{ $ref: "contrast-increased.tokens.json" }],
            },
          },
        },
        resolutionOrder: [
          { $ref: "#/sets/base" },
          { $ref: "#/modifiers/contrast" },
        ],
      },
      "tokens/base.tokens.json": { ui: { "on-primary": color("#1a1a1a") } },
      "tokens/contrast-increased.tokens.json": {
        color: { lime: { "400": color("#35530e") } },
      },
    }).map(([file, json]) => [file, JSON.stringify(json)]),
  );
  const source = parseDesign((file) => files.get(file));
  if (!source) throw new Error("the lime design does not parse");
  return source;
}

/** A design system that sets only the style of the active menu item. */
function activeStyle(style: "tinted" | "solid" | "outline"): DesignSource {
  const source = parseDesign((file) =>
    file === "theme.json"
      ? JSON.stringify({ components: { nav: { "*": { active: style } } } })
      : undefined,
  );
  if (!source) throw new Error(`the ${style} design does not parse`);
  return source;
}

/** Nuxt UI declares the secondary role from its palette, in each scheme. */
const DECLARED = {
  light: { "--ui-secondary": "var(--ui-color-secondary-500)" },
  dark: { "--ui-secondary": "var(--ui-color-secondary-400)" },
};

function withSidebarSurface(
  values: Record<string, string>,
): Record<string, string> {
  const background = values["--dms-sidebar-bg"];
  return background === undefined
    ? values
    : { "--dms-surface-sidebar": background, ...values };
}

function dms(
  light: Record<string, string> = {},
  dark: Record<string, string> = {},
): CompiledValues {
  return {
    light: { ...COMPILED_DMS_DEFAULT.light, ...withSidebarSurface(light) },
    dark: { ...COMPILED_DMS_DEFAULT.dark, ...withSidebarSurface(dark) },
    increasedContrast: COMPILED_DMS_DEFAULT.increasedContrast,
  };
}

function onPage(values: CompiledValues): CompiledValues {
  return {
    light: { ...values.light, "--ui-bg-muted": values.light["--ui-bg"] ?? "" },
    dark: { ...values.dark, "--ui-bg-muted": values.dark["--ui-bg"] ?? "" },
    increasedContrast: values.increasedContrast,
  };
}

function input(overrides: Partial<HealthInput> = {}): HealthInput {
  const values = overrides.values ?? dms();
  return {
    values,
    canvasValues: {
      light: { ...DECLARED.light, ...values.light },
      dark: { ...DECLARED.light, ...DECLARED.dark, ...values.dark },
    },
    ownInks: new Set(),
    computedInks: undefined,
    issues: [],
    warnings: [],
    colorModes: ["light", "dark"],
    designProblem: undefined,
    ...overrides,
  };
}

const summary = (findings: HealthFinding[]) =>
  findings.map((finding) =>
    finding.kind === "contrast"
      ? `${finding.severity} ${finding.pair} ${finding.role} ${finding.scheme}${finding.contrast === "increased" ? " increased" : ""} ${finding.ratio}`
      : `${finding.severity} ${finding.kind}`,
  );

describe("the design system's health", () => {
  it("reports nothing on the DMS default, whose every pair reads at AA (fails when a pair at AA is reported)", () => {
    expect(summary(designHealth(input()))).toEqual([]);
  });

  it("reports white the project sets on a magenta fill, with what the compiler would choose (fails when a manual override goes unreported or loses its computed contrast)", () => {
    const magenta = {
      "--dms-accent-fill": "#ff00ff",
      "--ui-on-primary": "#ffffff",
    };
    const computed = {
      "--dms-accent-fill": "#ff00ff",
      "--ui-on-primary": "#03171b",
    };
    const findings = designHealth(
      input({
        values: dms(magenta, magenta),
        ownInks: new Set(["--ui-on-primary"]),
        computedInks: dms(computed, computed),
      }),
    );

    expect(summary(findings)).toEqual([
      "warning on-fill primary light 3.13",
      "warning on-fill primary dark 3.13",
    ]);
    expect(findings[0]).toMatchObject({
      ownInk: true,
      computedRatio: 5.86,
      text: "#ffffff",
      surface: "#ff00ff",
    });
  });

  it("reports the project's label on a fill that increased contrast darkens, in each scheme at increased contrast (fails when only normal contrast is measured)", () => {
    const findings = designHealth(
      input({
        values: compiled(limeWithDarkerFillAtIncreasedContrast()),
        ownInks: new Set(["--ui-on-primary"]),
      }),
    );

    expect(summary(findings)).toEqual([
      "error on-fill primary light increased 1.98",
      "error on-fill primary dark increased 1.98",
    ]);
  });

  it("lists nothing about a colour mode the design never draws (fails when a dark-only design is told of its light text)", () => {
    const values = onPage(dms({ "--ui-text-muted": "#647d67" }));

    const findings = designHealth(input({ values, colorModes: ["dark"] }));

    expect(summary(findings).join()).not.toContain(" light ");
  });

  it("reports a text just under AA, which reads 4.49 and not 4.5 (fails when the ratio is rounded to the nearest before the AA check)", () => {
    const findings = designHealth(
      input({ values: onPage(dms({ "--ui-text-muted": "#647d67" })) }),
    );

    expect(summary(findings)).toContain(
      "warning muted-text neutral light 4.49",
    );
  });

  it("reports a pair at 4.497:1, shown 4.49 where rounding would show 4.5 and pass it (fails when the ratio is rounded to the nearest)", () => {
    const findings = designHealth(
      input({ values: onPage(dms({ "--ui-text-dimmed": "#5e7f5d" })) }),
    );

    expect(summary(findings)).toContain(
      "warning dimmed-text neutral light 4.49",
    );
  });

  it("counts one finding per role and check, whatever the schemes and contrasts it is listed in (fails when the count is per scheme)", () => {
    const findings = designHealth(
      input({
        values: compiled(limeWithDarkerFillAtIncreasedContrast()),
        ownInks: new Set(["--ui-on-primary"]),
        warnings: [
          { path: "/pages/0", message: "one", title: "One", hint: "Fix one" },
          { path: "/pages/0", message: "two", title: "Two", hint: "Fix two" },
        ],
      }),
    );

    expect(findings).toHaveLength(4);
    expect(healthCount(findings)).toBe(3);
  });

  it("follows the var() a stylesheet declares a role's text with, in each scheme (fails when a declared role is skipped or read in the wrong scheme)", () => {
    const values = dms({ "--ui-color-secondary-500": "#8c57fe" });
    delete values.light["--ui-secondary"];
    const findings = designHealth(input({ values }));

    expect(summary(findings)).toEqual([
      "warning role-text secondary light 3.94",
    ]);
  });

  it("lists errors before warnings, a contrast under 3:1 as an error, and carries the spec's issues and warnings (fails when the order or a severity is wrong)", () => {
    const findings = designHealth(
      input({
        values: dms({ "--ui-text-dimmed": "#d0d0d0" }),
        issues: [
          {
            path: "/pages/0/tree/0/options/title",
            message: "Required",
            title: "Title is required",
            hint: "Set the title",
          },
        ],
        warnings: [
          {
            path: "/pages/1/tree/2/children/0",
            message: "#ff0000 is a hard colour",
            title: "Hard colour",
            hint: "Use a design token",
          },
        ],
        designProblem: "design/theme.json: is not JSON",
      }),
    );

    expect(summary(findings)).toEqual([
      "error design-problem",
      "error spec-issue",
      "error dimmed-text neutral light 1.42",
      "warning spec-warning",
    ]);
  });
});

describe("the sidebar's health", () => {
  const SIDEBAR_VARIABLES = [
    "--dms-sidebar-bg",
    "--dms-sidebar-text",
    "--dms-sidebar-text-muted",
    "--dms-sidebar-text-dimmed",
    "--dms-sidebar-nav-active-text",
  ];

  it("measures every sidebar variable the DMS default compiles, in light and dark, so a probe is never skipped for want of a colour (fails when a variable does not resolve to a colour)", () => {
    for (const scheme of ["light", "dark"] as const) {
      for (const name of SIDEBAR_VARIABLES) {
        expect(
          resolvedColour(COMPILED_DMS_DEFAULT[scheme], name),
          `${name} in ${scheme}`,
        ).toMatch(/^#[\da-f]{6}$/);
      }
    }
  });

  it.each(["tinted", "solid", "outline"] as const)(
    "reports nothing on the DMS default with the %s active item, where the page's own probes report nothing (fails when a sidebar probe fires on a pair the page passes)",
    (style) => {
      expect(
        summary(designHealth(input({ values: compiled(activeStyle(style)) }))),
      ).toEqual([]);
    },
  );

  it("reports the sidebar's text, muted text, dimmed text and active item on a dark sidebar that sets none of them, and none of the page's (fails when the sidebar's text is read on the page's background)", () => {
    const dark = { "--dms-sidebar-bg": "#101418" };
    const findings = designHealth(input({ values: dms(dark, dark) }));

    expect(summary(findings)).toEqual([
      "error sidebar-text neutral light 1.44",
      "error sidebar-muted-text neutral light 2.32",
      "error sidebar-active-text neutral light 2.71",
      "warning sidebar-dimmed-text neutral light 3.52",
    ]);
  });

  it("reports the muted text on the sidebar's surface and the dimmed text on its field when a dark sidebar lights its text but keeps the page's surface and field (fails when the chips, outline buttons and search are measured on the sidebar's background)", () => {
    const lit = {
      "--dms-sidebar-bg": "#101418",
      "--dms-sidebar-text": "#f4f6f8",
      "--dms-sidebar-text-muted": "#c9d1d9",
      "--dms-sidebar-text-dimmed": "#aab4bf",
      "--dms-sidebar-nav-active-text": "#f4f6f8",
    };
    const pairs = designHealth(input({ values: dms(lit, lit) })).flatMap(
      (finding) =>
        finding.kind === "contrast" && finding.scheme === "light"
          ? [finding.pair]
          : [],
    );

    expect(pairs).toEqual(["sidebar-surface-text", "sidebar-field-text"]);
  });

  it("measures the active item on its fill when that is an opaque colour, else on the sidebar's background (fails when a tint is read as the surface or a solid fill is ignored)", () => {
    const solid = {
      "--dms-sidebar-nav-active-bg": "#ffee00",
      "--dms-sidebar-nav-active-text": "#ffffff",
    };
    const tinted = {
      "--dms-sidebar-nav-active-bg": "rgba(255, 238, 0, 0.1)",
      "--dms-sidebar-nav-active-text": "#ffffff",
    };
    const onFill = designHealth(input({ values: dms(solid) })).find(
      (finding) =>
        finding.kind === "contrast" && finding.pair === "sidebar-active-text",
    );
    const onTint = designHealth(input({ values: dms(tinted) })).find(
      (finding) =>
        finding.kind === "contrast" && finding.pair === "sidebar-active-text",
    );

    expect(onFill).toMatchObject({ surface: "#ffee00", text: "#ffffff" });
    expect(onTint).toMatchObject({ surface: "#fafbfb", text: "#ffffff" });
  });

  it("leads to the sidebar card for its text and the nav card for the active item, and marks no role card (fails when a sidebar finding marks the neutral card or leads to the board)", () => {
    const values = dms({
      "--dms-sidebar-bg": "#ffffff",
      "--dms-sidebar-text": "#eeeeee",
      "--dms-sidebar-nav-active-text": "#eeeeee",
    });
    const findings = designHealth(input({ values }));
    const place = (pair: string) =>
      findings.flatMap((finding) =>
        finding.kind === "contrast" && finding.pair === pair
          ? [healthPlace(finding)]
          : [],
      )[0];

    expect(place("sidebar-text")).toEqual({
      mode: "design",
      scheme: "light",
      card: { atom: "sidebar", variant: "default" },
    });
    expect(place("sidebar-active-text")).toEqual({
      mode: "design",
      scheme: "light",
      card: { atom: "nav", variant: "list" },
    });
    expect(roleFindings(findings, "neutral", "light")).toEqual([]);
  });
});

describe("where Go to leads", () => {
  it("opens the block a spec finding points into, its page alone, or nothing for the whole spec (fails when an option path is taken for a node)", () => {
    const at = (path: string) =>
      healthPlace({
        kind: "spec-warning",
        severity: "warning",
        path,
        message: "",
      });

    expect(at("/pages/1/tree/0/children/2/options/html")).toEqual({
      mode: "pages",
      page: 1,
      pointer: "/pages/1/tree/0/children/2",
    });
    expect(at("/pages/3/title")).toEqual({ mode: "pages", page: 3 });
    expect(at("")).toBeUndefined();
  });

  it("opens the role card in the scheme a contrast is measured in (fails when the scheme is dropped)", () => {
    const [finding] = designHealth(
      input({ values: dms({ "--ui-error": "#ff9999" }) }),
    );

    expect(finding && healthPlace(finding)).toEqual({
      mode: "design",
      role: "error",
      scheme: "light",
    });
  });
});

describe("a variable's colour", () => {
  it("is read through var() aliases, and not from anything else (fails on a loop or a color-mix taken as a colour)", () => {
    const variables = {
      "--a": "var(--b)",
      "--b": "var(--c, #000000)",
      "--c": "#AABBCC",
      "--loop": "var(--loop)",
      "--mix": "color-mix(in srgb, #fff 50%, #000)",
    };

    expect(resolvedColour(variables, "--a")).toBe("#aabbcc");
    expect(resolvedColour(variables, "--loop")).toBeUndefined();
    expect(resolvedColour(variables, "--mix")).toBeUndefined();
  });
});
