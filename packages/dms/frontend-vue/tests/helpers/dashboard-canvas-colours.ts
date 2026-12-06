import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defined } from "./defined";

/** The canvas colour of each scheme, as the dashboard's stylesheet gives it: the light one in the root block, the dark one after it. */
export function canvasColours() {
  const css = readFileSync(
    resolve(__dirname, "../../layers/dms-layout/app/assets/css/main.css"),
    "utf8",
  );
  const [light, dark] = [
    ...css.matchAll(/--ui-bg-muted:\s*(#[\da-f]{6})/g),
  ].map((match) => defined(match[1]));
  return { light: defined(light), dark: defined(dark) };
}
