import {
  designHealth,
  type ContrastFinding,
  type HealthFinding,
} from "../../layers/dms-ui/app/entries/utils/designHealth";
import type {
  CompiledValues,
  DesignValues,
} from "../../layers/dms-ui/app/entries/utils/designSystem";

interface CompiledDesignResult {
  resolved: DesignValues;
  increasedContrast: DesignValues;
  colorModes?: readonly ("light" | "dark")[];
}

/** Runs `designHealth` over a compiled design with empty issues/warnings. */
export function healthOf(
  compiled: CompiledDesignResult,
  options: {
    canvasValues?: DesignValues;
    colorModes?: readonly ("light" | "dark")[];
  } = {},
): HealthFinding[] {
  const values: CompiledValues = {
    ...compiled.resolved,
    increasedContrast: compiled.increasedContrast,
  };
  return designHealth({
    values,
    canvasValues: options.canvasValues ?? compiled.resolved,
    ownInks: new Set(),
    computedInks: undefined,
    issues: [],
    warnings: [],
    colorModes: [...(options.colorModes ?? ["light", "dark"])],
    designProblem: undefined,
  });
}

/** Returns only the contrast findings from `healthOf(compiled)`. */
export function contrastOf(compiled: CompiledDesignResult): ContrastFinding[] {
  return healthOf(compiled).filter(
    (finding: HealthFinding): finding is ContrastFinding =>
      finding.kind === "contrast",
  );
}

/** Builds an sRGB DTCG color value from `#rrggbb` and optional `alpha`. */
export const colour = (hex: string, alpha = 1) => ({
  colorSpace: "srgb",
  components: [1, 3, 5].map(
    (at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255,
  ),
  alpha,
});

/** Formats health findings into compact strings for test assertions. */
export const healthSummary = (findings: readonly HealthFinding[]): string[] =>
  findings.map((finding) =>
    finding.kind === "contrast"
      ? `${finding.severity} ${finding.pair} ${finding.role} ${finding.scheme}${finding.contrast === "increased" ? " increased" : ""} ${finding.ratio}`
      : `${finding.severity} ${finding.kind}`,
  );
