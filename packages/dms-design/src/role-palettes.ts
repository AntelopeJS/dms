import type { Role } from "./axes";
import type { DesignIssue } from "./design-error";
import { THEME_FILE } from "./envelope";

/** The steps of a Tailwind palette, which Nuxt UI declares for each role as `--ui-color-<role>-<step>`. */
export const STEPS = [
  50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950,
] as const;

const NUXT_UI_NEUTRAL_PALETTE = "old-neutral";

/** The variable of a palette step a role reads, the neutral palette from old-neutral as Nuxt UI reads it. */
export function paletteStep(palette: string, step: number): string {
  const name = palette === "neutral" ? NUXT_UI_NEUTRAL_PALETTE : palette;
  return `--color-${name}-${step}`;
}

/**
 * Reports each role whose palette lacks a step in light or in dark, since
 * Nuxt UI and the DMS read every step and a missing one leaves its
 * variables undefined.
 */
export function checkRolePalettes(
  uiColors: Readonly<Partial<Record<Role, string>>>,
  schemes: Readonly<
    Record<"light" | "dark", { readonly variables: ReadonlySet<string> }>
  >,
  issues: DesignIssue[],
): void {
  for (const [role, palette] of Object.entries(uiColors)) {
    const [light = "", dark = ""] = [schemes.light, schemes.dark].map(
      ({ variables }) =>
        STEPS.filter((step) => !variables.has(paletteStep(palette, step))).join(
          ", ",
        ),
    );
    if (light === "" && dark === "") continue;
    const gaps =
      light === dark
        ? `${light} in light and dark`
        : [
            ...(light === "" ? [] : [`${light} in light`]),
            ...(dark === "" ? [] : [`${dark} in dark`]),
          ].join(" and ");
    issues.push({
      file: THEME_FILE,
      path: `roles.${role}`,
      message: `points at the palette ${palette}, which lacks the steps ${gaps}: a role palette holds every step from 50 to 950, which Nuxt UI and the DMS read`,
    });
  }
}
