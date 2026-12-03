import { compileDesign } from "./compile";
import { CHROME_ATTRIBUTE } from "./components";
import type { DmsDefaultDesign } from "./dms-default";

const CORNER_VARIABLE = /^--(?:ui-radius$|radius-|dms-radius-)/u;

/**
 * The rule that keeps the mockup editor's chrome on the DMS default corners:
 * every radius variable of the DMS default, resolved, on each element marked
 * {@link CHROME_ATTRIBUTE}, so a project's radius stops at the chrome. A
 * design surface inside the chrome declares the project's own again.
 */
export function chromeCss(dms: DmsDefaultDesign): string {
  const corners = Object.entries(
    compileDesign(dms.sources, dms).resolved.light,
  ).filter(([variable]) => CORNER_VARIABLE.test(variable));
  const lines = corners.map(
    ([variable, value]) => `    ${variable}: ${value};`,
  );
  return `@layer dms {\n  [${CHROME_ATTRIBUTE}] {\n${lines.join("\n")}\n  }\n}\n`;
}
