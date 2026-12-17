import {
  compileDesign,
  type DesignSource,
  dmsDefaultDesign,
  parseDesign,
} from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import {
  type ContrastFinding,
  designHealth,
  type HealthFinding,
  resolvedColour,
} from "../layers/dms-ui/app/entries/utils/designHealth";
import { contrastRatio } from "../layers/dms-ui/app/entries/utils/designSystemView";

const dmsDefault = dmsDefaultDesign();

const AMBER = "#f59e0b";

const colour = (hex: string, alpha = 1) => ({
  colorSpace: "srgb",
  components: [1, 3, 5].map(
    (at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255,
  ),
  alpha,
});

const fade = (hex: string) => ({
  $type: "gradient",
  $value: [
    { color: colour(hex), position: 0 },
    { color: colour(hex, 0), position: 0.7 },
  ],
});

/**
 * An aurora of one bright stop in both corners, drawn under cards of the given
 * translucency. A header with no fill leaves the card alone to be measured
 * over the canvas.
 */
function aurora(
  translucency: "opaque" | "glass",
  headerFill: "choice" | "none",
): DesignSource {
  const dmsTokens = {
    canvas: { "gradient-1": fade(AMBER), "gradient-2": fade(AMBER) },
    surface:
      headerFill === "none"
        ? { header: { $type: "color", $value: colour("#000000", 0) } }
        : undefined,
  };
  const files = new Map(
    Object.entries({
      "theme.json": {
        resolver: "tokens/design.resolver.json",
        components: {
          surface: { "*": { translucency } },
          canvas: { "*": { backdrop: "aurora" } },
        },
      },
      "tokens/design.resolver.json": {
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
        resolutionOrder: [{ $ref: "#/sets/base" }],
      },
      "tokens/base.tokens.json": {
        dms: dmsTokens,
      },
    }).map(([file, json]) => [file, JSON.stringify(json)]),
  );
  const source = parseDesign((file) => files.get(file));
  if (!source) throw new Error("the aurora design does not parse");
  return source;
}

function health(
  translucency: "opaque" | "glass",
  headerFill: "choice" | "none" = "choice",
) {
  const compiled = compileDesign(
    [...dmsDefault.sources, aurora(translucency, headerFill)],
    dmsDefault,
  );
  const findings = designHealth({
    values: { ...compiled.resolved, increasedContrast: compiled.increasedContrast },
    canvasValues: compiled.resolved,
    ownInks: new Set(),
    computedInks: undefined,
    issues: [],
    warnings: [],
    designProblem: undefined,
  });
  return {
    compiled,
    contrast: findings.filter(
      (finding: HealthFinding): finding is ContrastFinding =>
        finding.kind === "contrast",
    ),
  };
}

const find = (
  findings: readonly ContrastFinding[],
  pair: ContrastFinding["pair"],
  scheme: "light" | "dark",
) =>
  findings.find((finding) => finding.pair === pair && finding.scheme === scheme);

describe("the Health panel's contrast over the canvas", () => {
  it("reports no text on an opaque card over an aurora whose stop is bright, since an opaque card hides the canvas (fails when the canvas is measured under an opaque card)", () => {
    expect(health("opaque").contrast).toEqual([]);
  });

  it("reports a muted text, a role's text and the sidebar's text that break AA on a glass card or sidebar over the bright stop, naming the worst ratio and the surface colour that gives it, the header drawing no fill so that the card is the one measured (fails when only --ui-bg is measured, or the card's own colour without the canvas under it)", () => {
    const { compiled, contrast } = health("glass", "none");
    const light = compiled.resolved.light;
    const page = resolvedColour(light, "--ui-bg");
    const dimmed = find(contrast, "dimmed-text", "light");
    const sidebar = find(contrast, "sidebar-dimmed-text", "light");

    expect(dimmed?.ratio).toBeLessThan(4.5);
    expect(dimmed?.surface).not.toBe(page);
    expect(dimmed?.surface).toMatch(/^#[\da-f]{6}$/u);
    expect(dimmed && contrastRatio(dimmed.text, dimmed.surface)).toBe(
      dimmed?.ratio,
    );
    expect(sidebar?.ratio).toBeLessThan(4.5);
    expect(sidebar?.surface).not.toBe(resolvedColour(light, "--dms-sidebar-bg"));
    expect(find(contrast, "role-text", "dark")?.severity).toBe("error");
  });

  it("measures a header that draws a fill over the canvas too, which a header with none leaves out: the muted text breaks AA on the glass header only (fails when the header's surface is skipped)", () => {
    const filled = find(health("glass").contrast, "muted-text", "light");
    const bare = find(health("glass", "none").contrast, "muted-text", "light");

    expect(filled?.ratio).toBeLessThan(4.5);
    expect(bare).toBeUndefined();
  });

  it("reports the lowest ratio over every colour the canvas shows, not the first (fails when a finding names the card over the canvas colour alone, or the first combination)", () => {
    const { compiled, contrast } = health("glass", "none");
    const dimmed = find(contrast, "dimmed-text", "light");
    const text = dimmed?.text ?? "";
    const light = compiled.resolved.light;
    const ratios = [
      resolvedColour(light, "--ui-bg"),
      resolvedColour(light, "--ui-bg-muted"),
    ].map((surface) => contrastRatio(text, surface ?? ""));

    expect(dimmed?.ratio).toBeLessThanOrEqual(Math.min(...ratios.map(Number)));
  });
});
