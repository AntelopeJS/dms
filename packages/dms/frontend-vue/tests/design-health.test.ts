import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import {
  designHealth,
  type HealthFinding,
  type HealthInput,
  healthPlace,
  resolvedColour,
} from "../layers/dms-ui/app/entries/utils/designHealth";
import type { DesignValues } from "../layers/dms-ui/app/entries/utils/designSystem";

const dmsDefault = dmsDefaultDesign();
/** The DMS default as P1d compiles it, its on-colours chosen by contrast: every pair at AA or more. */
const DMS: DesignValues = compileDesign(
  dmsDefault.sources,
  dmsDefault,
).resolved;

/** Nuxt UI declares the secondary role from its palette, in each scheme. */
const DECLARED = {
  light: { "--ui-secondary": "var(--ui-color-secondary-500)" },
  dark: { "--ui-secondary": "var(--ui-color-secondary-400)" },
};

function dms(
  light: Record<string, string> = {},
  dark: Record<string, string> = {},
): DesignValues {
  return {
    light: { ...DMS.light, ...light },
    dark: { ...DMS.dark, ...dark },
  };
}

function input(overrides: Partial<HealthInput> = {}): HealthInput {
  const values = overrides.values ?? dms();
  return {
    values,
    drawn: {
      light: { ...DECLARED.light, ...values.light },
      dark: { ...DECLARED.light, ...DECLARED.dark, ...values.dark },
    },
    ownInks: new Set(),
    computedInks: undefined,
    issues: [],
    warnings: [],
    designProblem: undefined,
    ...overrides,
  };
}

const summary = (findings: HealthFinding[]) =>
  findings.map((finding) =>
    finding.kind === "contrast"
      ? `${finding.severity} ${finding.pair} ${finding.role} ${finding.scheme} ${finding.ratio}`
      : `${finding.severity} ${finding.kind}`,
  );

describe("the design system's health", () => {
  it("reports the one pair the DMS default draws below AA, the secondary text on white, and nothing else (fails when a pair at AA is reported or a compiled one skipped)", () => {
    expect(summary(designHealth(input()))).toEqual([
      "warning role-text secondary light 4.4",
    ]);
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
      "warning on-fill primary light 3.14",
      "warning role-text secondary light 4.4",
      "warning on-fill primary dark 3.14",
    ]);
    expect(findings[0]).toMatchObject({
      own: true,
      computed: 5.86,
      text: "#ffffff",
      surface: "#ff00ff",
    });
  });

  it("follows the var() a stylesheet declares a role's text with, in each scheme (fails when a declared role is skipped or read in the wrong scheme)", () => {
    const findings = designHealth(
      input({
        values: dms({ "--ui-color-secondary-500": "#8c57fe" }),
      }),
    );

    expect(summary(findings)).toEqual([
      "warning role-text secondary light 4.28",
    ]);
  });

  it("lists errors before warnings, a contrast under 3:1 as an error, and carries the spec's issues and warnings (fails when the order or a severity is wrong)", () => {
    const findings = designHealth(
      input({
        values: dms({ "--ui-text-dimmed": "#d0d0d0" }),
        issues: [
          { path: "/pages/0/tree/0/options/title", message: "Required" },
        ],
        warnings: [
          {
            path: "/pages/1/tree/2/children/0",
            message: "#ff0000 is a hard colour",
          },
        ],
        designProblem: "design/theme.json: is not JSON",
      }),
    );

    expect(summary(findings)).toEqual([
      "error design-problem",
      "error spec-issue",
      "error dimmed-text neutral light 1.54",
      "warning role-text secondary light 4.4",
      "warning spec-warning",
    ]);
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
