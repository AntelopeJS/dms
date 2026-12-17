import {
  compileDesign,
  DESIGN_PRESETS,
  type DesignPreset,
  designPresetDirectory,
  dmsDefaultDesign,
  readDesign,
} from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import {
  AA_CONTRAST,
  designHealth,
  type HealthFinding,
  resolvedColour,
} from "../layers/dms-ui/app/entries/utils/designHealth";
import type {
  CompiledValues,
  DesignValues,
} from "../layers/dms-ui/app/entries/utils/designSystem";
import { contrastRatio } from "../layers/dms-ui/app/entries/utils/designSystemView";

const dmsDefault = dmsDefaultDesign();

/** Contrast of a data colour on the card behind it: the README's rule for `dms.data.1` to `dms.data.8`. */
const DATA_CONTRAST = 3;
const DATA_COLOURS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/**
 * The surfaces text sits on: the page and the popovers, the card, the canvas
 * behind the cards and the bands inside a card. The Health panel measures the
 * first only.
 */
const SURFACES = [
  "--ui-bg",
  "--dms-surface-card",
  "--ui-bg-muted",
  "--dms-bg-muted",
] as const;
const TEXTS = [
  "--ui-text-highlighted",
  "--ui-text",
  "--ui-text-toned",
  "--ui-text-muted",
  "--ui-text-dimmed",
] as const;

function compilePreset(id: DesignPreset) {
  const preset = readDesign(designPresetDirectory(id));
  if (preset === undefined)
    throw new Error(`the ${id} preset has no theme.json`);
  return compileDesign([...dmsDefault.sources, preset], dmsDefault);
}

/** The Health panel's contrast findings of a design: its labels on fills at both contrasts, and its text pairs in `canvasValues`. */
function contrastFindings(
  values: CompiledValues,
  canvasValues: DesignValues,
): HealthFinding[] {
  return designHealth({
    values,
    canvasValues,
    ownInks: new Set(),
    computedInks: undefined,
    issues: [],
    warnings: [],
    designProblem: undefined,
  });
}

const summary = (findings: readonly HealthFinding[]) =>
  findings.map((finding) =>
    finding.kind === "contrast"
      ? `${finding.severity} ${finding.pair} ${finding.role} ${finding.scheme}${finding.contrast === "increased" ? " increased" : ""} ${finding.ratio}`
      : `${finding.severity} ${finding.kind}`,
  );

describe.each(DESIGN_PRESETS)("the %s preset", (id) => {
  const compiled = compilePreset(id);
  const values: CompiledValues = {
    ...compiled.resolved,
    increasedContrast: compiled.increasedContrast,
  };
  const { colorModes } = compiled;

  it("reads every colour the Health panel measures as a #rrggbb in each mode it supports, so no pair goes unchecked (fails when a value is a gradient or a translucent colour the check skips)", () => {
    const unread = colorModes.flatMap((mode) =>
      [...SURFACES, "--dms-sidebar-bg", "--dms-sidebar-nav-active-text"].filter(
        (name) => resolvedColour(compiled.resolved[mode], name) === undefined,
      ),
    );

    expect(unread).toEqual([]);
  });

  it("has no contrast finding in any mode it supports, at normal and at increased contrast (fails when a text, a label on a fill or the sidebar reads below 4.5:1)", () => {
    const atIncreasedContrast = contrastFindings(
      values,
      compiled.increasedContrast,
    ).filter(
      (finding) => finding.kind !== "contrast" || finding.pair !== "on-fill",
    );
    const findings = [
      ...contrastFindings(values, compiled.resolved),
      ...atIncreasedContrast,
    ].filter(
      (finding) =>
        finding.kind !== "contrast" || colorModes.includes(finding.scheme),
    );

    expect(summary(findings)).toEqual([]);
  });

  it("reads every text step at 4.5:1 or more on the page, the card, the canvas and the card's bands, at normal and at increased contrast (fails when a surface a preset repaints leaves a text step below AA there)", () => {
    const weak = colorModes.flatMap((mode) =>
      [compiled.resolved, compiled.increasedContrast].flatMap((values, at) => {
        const variables = values[mode];
        return SURFACES.flatMap((surface) =>
          TEXTS.flatMap((text) => {
            const ink = resolvedColour(variables, text);
            const ground = resolvedColour(variables, surface);
            const ratio =
              ink === undefined || ground === undefined
                ? undefined
                : contrastRatio(ink, ground);
            return ratio !== undefined && ratio >= AA_CONTRAST
              ? []
              : [
                  `${mode}${at === 0 ? "" : " increased"} ${text} ${ink} on ${surface} ${ground}: ${ratio}`,
                ];
          }),
        );
      }),
    );

    expect(weak).toEqual([]);
  });

  it("keeps each data colour at 3:1 or more on the page and on the card in each mode it supports (fails when a dms.data step reads below 3:1 on --ui-bg or --dms-surface-card)", () => {
    const weak = colorModes.flatMap((mode) => {
      const variables = compiled.resolved[mode];
      return ["--ui-bg", "--dms-surface-card"].flatMap((surface) => {
        const card = resolvedColour(variables, surface);
        return DATA_COLOURS.flatMap((step) => {
          const colour = resolvedColour(variables, `--dms-data-${step}`);
          const ratio =
            card === undefined || colour === undefined
              ? undefined
              : contrastRatio(colour, card);
          return ratio !== undefined && ratio >= DATA_CONTRAST
            ? []
            : [
                `${mode} data-${step} ${colour} on ${surface} ${card}: ${ratio}`,
              ];
        });
      });
    });

    expect(weak).toEqual([]);
  });
});
