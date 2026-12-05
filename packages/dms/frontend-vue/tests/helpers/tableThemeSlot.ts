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
