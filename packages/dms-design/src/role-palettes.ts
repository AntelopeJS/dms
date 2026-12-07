import type { Role } from "./axes";
import type { CssBlock } from "./compile";
import type { DesignIssue } from "./design-error";
import { THEME_FILE } from "./envelope";

export const STEPS = [
  50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950,
] as const;

const NUXT_UI_NEUTRAL_PALETTE = "old-neutral";

export function paletteTokens(palette: string): string {
  return palette === "neutral" ? NUXT_UI_NEUTRAL_PALETTE : palette;
}

export function paletteStep(palette: string, step: number): string {
  return `--color-${paletteTokens(palette)}-${step}`;
}

const SCHEMES: readonly CssBlock[] = ["light", "dark"];

export function checkRolePalettes(
  uiColors: Readonly<Partial<Record<Role, string>>>,
  contexts: readonly {
    readonly block: CssBlock;
    readonly values: { readonly variables: ReadonlySet<string> };
  }[],
  issues: DesignIssue[],
): void {
  const schemes = contexts.filter(({ block }) => SCHEMES.includes(block));
  for (const [role, palette] of Object.entries(uiColors)) {
    const gaps = new Map(
      schemes
        .map(
          ({ block, values }) =>
            [
              block,
              STEPS.filter(
                (step) => !values.variables.has(paletteStep(palette, step)),
              ).join(", "),
            ] as const,
        )
        .filter(([, steps]) => steps !== ""),
    );
    if (gaps.size === 0) continue;
    const missing = [...new Set(gaps.values())];
    const text =
      missing.length === 1
        ? `${missing.join("")} in ${[...gaps.keys()].join(" and ")}`
        : [...gaps]
            .map(([block, steps]) => `${steps} in ${block}`)
            .join(" and ");
    issues.push({
      file: THEME_FILE,
      path: `roles.${role}`,
      message: `points at the palette ${palette}, which lacks the steps ${text}: a role palette holds every step from 50 to 950, which Nuxt UI and the DMS read`,
    });
  }
}
