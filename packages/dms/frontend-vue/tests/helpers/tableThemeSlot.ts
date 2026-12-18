import { readFileSync } from "node:fs";

const themeSource = readFileSync(
  new URL(
    "../../layers/dms-ui/app/build/components/table/tableComponentTheme.ts",
    import.meta.url,
  ),
  "utf8",
);

/**
 * The classes of a slot of the table theme, read as text: the theme reaches
 * Nuxt auto-imports and sits behind the layer's entry boundary.
 */
export function tableThemeSlot(slot: string): string[] {
  const match = new RegExp(`\\n    ${slot}:\\s*"([^"]*)"`).exec(themeSource);
  return (match?.[1] ?? "").split(" ");
}

/** The constants of the theme that hold a string of classes, by name. */
const CLASS_CONSTANTS = new Map(
  [...themeSource.matchAll(/\nconst (\w+) =\s*"([^"]*)";/g)].map(
    ([, name, value]) => [name, value] as const,
  ),
);

/**
 * The classes of the cells of a pinned column on one side, read as text with
 * the constants of the theme written out, for the same reason.
 */
export function tableThemePinnedCell(side: "left" | "right"): string[] {
  const match = new RegExp(
    `\\n      ${side}: \\{[\\s\\S]*?rowCell: \`([^\`]*)\``,
  ).exec(themeSource);
  const classes = (match?.[1] ?? "").replaceAll(
    /\$\{(\w+)\}/g,
    (_, name: string) => CLASS_CONSTANTS.get(name) ?? "",
  );
  return classes.split(/\s+/).filter(Boolean);
}
