import {
  compileDesign,
  DESIGN_PRESETS,
  type DesignPreset,
  designPresetDirectory,
  dmsDefaultDesign,
  readDesign,
} from "@antelopejs/dms-design";
import {
  canvasTexts,
  floatingSurfaceTexts,
  surfaceTextsOverCanvas,
} from "@antelopejs/dms-design/css-image";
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

const DATA_CONTRAST = 3;

/** The canvas itself, where page titles and a header with no fill sit, in every colour its layer shows. */
const CANVAS = "the canvas";
const DATA_COLOURS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

const SURFACES = [
  "--ui-bg",
  "--dms-surface-card",
  "--dms-surface-header",
  "--ui-bg-muted",
  "--dms-bg-muted",
  CANVAS,
] as const;
const SIDEBAR_SURFACES = ["--dms-sidebar-bg", "--dms-surface-sidebar"] as const;
const TEXTS = [
  "--ui-text-highlighted",
  "--ui-text",
  "--ui-text-toned",
  "--ui-text-muted",
  "--ui-text-dimmed",
] as const;

const ROLE_TEXTS = [
  "--ui-primary",
  "--ui-secondary",
  "--ui-success",
  "--ui-warning",
  "--ui-error",
  "--ui-info",
] as const;

function compilePreset(id: DesignPreset) {
  const preset = readDesign(designPresetDirectory(id));
  if (preset === undefined)
    throw new Error(`the ${id} preset has no theme.json`);
  return compileDesign([...dmsDefault.sources, preset], dmsDefault);
}

/** The colours a surface shows in `variables`: itself when opaque, else its worst case over the canvas, or undefined when it cannot be read. */
function shown(
  variables: Readonly<Record<string, string>>,
  surface: string,
): readonly string[] | undefined {
  return surface === CANVAS
    ? canvasTexts(variables)
    : surfaceTextsOverCanvas(variables, surface);
}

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

  it("reads every surface the Health panel measures in each mode it supports, a translucent one as its worst case over the canvas, and the sidebar's active text as a #rrggbb, so no pair goes unchecked (fails when a surface is a gradient the check skips, or a translucent one is measured on its own colour)", () => {
    const unread = colorModes.flatMap((mode) => {
      const variables = compiled.resolved[mode];
      return [
        ...[...SURFACES, ...SIDEBAR_SURFACES].filter(
          (name) => shown(variables, name) === undefined,
        ),
        ...["--dms-sidebar-nav-active-text"].filter(
          (name) => resolvedColour(variables, name) === undefined,
        ),
      ];
    });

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

  it("reads every text step at 4.5:1 or more on the page, the card, the header, the canvas and the card's bands, a translucent surface on its worst case over the canvas, at normal and at increased contrast (fails when a surface a preset repaints leaves a text step below AA there, or a translucent surface is measured on its own colour)", () => {
    const weak = colorModes.flatMap((mode) =>
      [compiled.resolved, compiled.increasedContrast].flatMap((values, at) => {
        const variables = values[mode];
        return SURFACES.flatMap((surface) =>
          (shown(variables, surface) ?? [undefined]).flatMap((ground) =>
            TEXTS.flatMap((text) => {
              const ink = resolvedColour(variables, text);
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
          ),
        );
      }),
    );

    expect(weak).toEqual([]);
  });

  it("reads every text step and role text at 4.5:1 or more on a menu or a popover over content of any colour, which for a translucent one is its composite over black, over white and the backdrop that matches the text, at normal and at increased contrast (fails when a translucent popover is measured on the canvas only, or keeps so little of its colour that a text meets a backdrop that nearly matches it)", () => {
    const weak = colorModes.flatMap((mode) =>
      [compiled.resolved, compiled.increasedContrast].flatMap((values, at) => {
        const variables = values[mode];
        return [...TEXTS, ...ROLE_TEXTS].flatMap((text) => {
          const backdrops = floatingSurfaceTexts(
            variables,
            "--dms-surface-popover",
            text,
          );
          const ink = resolvedColour(variables, text);
          if (backdrops === undefined || ink === undefined) {
            return [`${mode} ${text} cannot be read`];
          }
          return backdrops.flatMap((backdrop) => {
            const ratio = contrastRatio(ink, backdrop);
            return ratio !== undefined && ratio >= AA_CONTRAST
              ? []
              : [
                  `${mode}${at === 0 ? "" : " increased"} ${text} ${ink} on the popover ${backdrop}: ${ratio}`,
                ];
          });
        });
      }),
    );

    expect(weak).toEqual([]);
  });

  it("keeps each data colour at 3:1 or more on the page and on the card, a translucent card on its worst case over the canvas, in each mode it supports (fails when a dms.data step reads below 3:1 on --ui-bg or --dms-surface-card, or a translucent card is measured on its own colour)", () => {
    const weak = colorModes.flatMap((mode) => {
      const variables = compiled.resolved[mode];
      return ["--ui-bg", "--dms-surface-card"].flatMap((surface) =>
        (shown(variables, surface) ?? [undefined]).flatMap((card) =>
          DATA_COLOURS.flatMap((step) => {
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
          }),
        ),
      );
    });

    expect(weak).toEqual([]);
  });
});
