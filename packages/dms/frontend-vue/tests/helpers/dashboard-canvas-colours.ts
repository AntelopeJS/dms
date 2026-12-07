import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";
import { defined } from "./defined";

const dms = dmsDefaultDesign();
const { resolved } = compileDesign(dms.sources, dms);

/** The value of a dashboard variable such as `--ui-bg-muted` in `scheme`, as the design system the DMS ships resolves it. */
export function themeValue(
  scheme: "light" | "dark",
  variable: string,
): string {
  return defined(new Map(Object.entries(resolved[scheme])).get(variable));
}

/** The canvas colour of each scheme, as the DMS default design gives it. */
export function canvasColours() {
  return {
    light: themeValue("light", "--ui-bg-muted"),
    dark: themeValue("dark", "--ui-bg-muted"),
  };
}
