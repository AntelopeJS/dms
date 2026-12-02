import fs from "node:fs";
import path from "node:path";
import {
  type CompiledDesign,
  compileDesign,
  dmsDefaultDesign,
  readDesign,
} from "@antelopejs/dms-design";
import type { ThemeLayerMigration } from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { JsonObjectSchema } from "../../../../mcp/json";
import { designPath, layerPath, readDesignJson } from "./design-harness";
import type { LayerFiles } from "./theme-layers";

type Mode = "light" | "dark";

const MODES_OF_FILE = new Map<string, readonly Mode[]>([
  ["tokens/base.tokens.json", ["light", "dark"]],
  ["tokens/light.tokens.json", ["light"]],
  ["tokens/dark.tokens.json", ["dark"]],
]);

const NAMED_COLORS = new Map([
  ["black", "#000000"],
  ["white", "#ffffff"],
]);

const TOKEN = z.object({ $type: z.string() });

/** Writes the files of a layer into the fixture's layer. */
export function writeLayer(files: LayerFiles): void {
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(layerPath(relative)), { recursive: true });
    fs.writeFileSync(layerPath(relative), content);
  }
}

/** The value the rules of the stylesheet under `selector` give the variable, as written. */
export function declaredValue(
  css: string,
  selector: string,
  variable: string,
): string {
  const opening = `\n${selector} {`;
  for (
    let start = css.indexOf(opening);
    start >= 0;
    start = css.indexOf(opening, start + 1)
  ) {
    const block = css.slice(start, css.indexOf("\n}", start));
    const value = new RegExp(`${variable}:\\s*([^;]+);`, "u").exec(block)?.[1];
    if (value !== undefined) return value;
  }
  throw new Error(`${selector} sets no ${variable}`);
}

/** A shadow layer as CSS computes it: four lengths with units, then the color. */
function shadowLayer(layer: string): string {
  const color =
    /(?:rgb|rgba|hsl|oklch)\([^)]*\)|#[\da-f]+/iu.exec(layer)?.[0] ?? "";
  const lengths = layer
    .replace(color, "")
    .trim()
    .split(" ")
    .map((length) => (length === "0" ? "0px" : length));
  while (lengths.length < 4) lengths.push("0px");
  return `${lengths.join(" ")} ${color}`;
}

/**
 * A CSS value as the browser reads it: named colors as their hex, families
 * unquoted, shadow lengths with their units and the spread spelled out, a
 * formula with no space inside its parentheses. Written apart from the
 * migration's reader, so it can tell it wrong.
 */
export function computed(value: string, type: string): string {
  const text = value
    .replaceAll(/\s+/gu, " ")
    .trim()
    .toLowerCase()
    .replaceAll("( ", "(")
    .replaceAll(" )", ")");
  if (type === "color") return NAMED_COLORS.get(text) ?? text;
  if (type === "fontFamily") {
    return text
      .split(",")
      .map((family) => family.trim().replaceAll('"', ""))
      .join(",");
  }
  return type === "shadow"
    ? text
        .split(/,\s*(?=-?\d)/u)
        .map(shadowLayer)
        .join(", ")
    : text;
}

function tokenType(file: string, tokenPath: string): string {
  let node: unknown = readDesignJson(file);
  for (const name of tokenPath.split(".")) {
    const group = JsonObjectSchema.parse(node);
    node = Object.hasOwn(group, name) ? group[name] : undefined;
  }
  return TOKEN.parse(node).$type;
}

/** The fixture's design compiled over the DMS default. */
export function compiledDesign(): CompiledDesign {
  const dms = dmsDefaultDesign();
  const project = readDesign(designPath(""));
  return compileDesign(
    project === undefined ? dms.sources : [...dms.sources, project],
    dms,
  );
}

/** How many moved custom properties compile to the value the stylesheet set, and which do not. */
export interface ValueCheck {
  checked: number;
  same: number;
  differences: string[];
}

/**
 * Each moved custom property against what the migrated design compiles to
 * over the DMS default, in every mode its token file applies in.
 */
export function sameValues(
  report: ThemeLayerMigration,
  stylesheet: string,
): ValueCheck {
  const compiled = compiledDesign();
  const check: ValueCheck = { checked: 0, same: 0, differences: [] };
  for (const { what, to } of report.moved) {
    const [file = "", tokenPath] = to.split(" ");
    const modes = MODES_OF_FILE.get(file);
    const declaration = /^(.*) \{ (--[\w-]+) \}$/u.exec(what);
    if (
      modes === undefined ||
      tokenPath === undefined ||
      declaration === null
    ) {
      continue;
    }
    const [, selector = "", variable = ""] = declaration;
    const type = tokenType(file, tokenPath);
    const source = computed(
      declaredValue(stylesheet, selector, variable),
      type,
    );
    const outputs = modes.map((mode) =>
      computed(compiled.resolved[mode][variable] ?? "", type),
    );
    check.checked += 1;
    if (outputs.every((output) => output === source)) check.same += 1;
    else {
      check.differences.push(
        `${variable}: ${source} gave ${outputs.join(" / ")}`,
      );
    }
  }
  return check;
}

/** The value a compiled block of the DMS layer gives the variable. */
export function compiledDeclaration(
  css: string,
  selector: ":root" | ".dark",
  variable: string,
): string {
  const start = css.indexOf(`\n  ${selector} {\n`, css.indexOf("@layer dms"));
  const body = css.slice(start, css.indexOf("\n  }", start));
  return new RegExp(`${variable}: ([^;]+);`, "u").exec(body)?.[1] ?? "";
}
