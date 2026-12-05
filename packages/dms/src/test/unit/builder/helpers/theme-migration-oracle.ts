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

const GROUP = z.record(z.string(), z.json());

export function writeLayer(files: LayerFiles): void {
  for (const [relative, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(layerPath(relative)), { recursive: true });
    fs.writeFileSync(layerPath(relative), content);
  }
}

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

function legacyRgb(text: string): string {
  return text.replaceAll(/rgba?\(([^)]*)\)/giu, (_, channels: string) => {
    const [red, green, blue, alpha = "1"] = channels
      .split(/[\s,/]+/u)
      .filter((channel) => channel !== "");
    return `rgba(${red}, ${green}, ${blue}, ${Number(alpha)})`;
  });
}

function shadowLayer(layer: string): string {
  const color =
    /(?:rgba|hsl|oklch)\([^)]*\)|#[\da-f]+/iu.exec(layer)?.[0] ?? "";
  const lengths = layer
    .replace(color, "")
    .trim()
    .split(" ")
    .map((length) => (length === "0" ? "0px" : length));
  while (lengths.length < 4) lengths.push("0px");
  return `${lengths.join(" ")} ${color}`;
}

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
    ? legacyRgb(text)
        .split(/,\s*(?![^(]*\))/u)
        .map(shadowLayer)
        .join(", ")
    : text;
}

function tokenType(file: string, tokenPath: string): string {
  let node: unknown = readDesignJson(file);
  for (const name of tokenPath.split(".")) {
    const group = GROUP.parse(node);
    node = Object.hasOwn(group, name) ? group[name] : undefined;
  }
  return TOKEN.parse(node).$type;
}

export function compiledDesign(): CompiledDesign {
  const dms = dmsDefaultDesign();
  const project = readDesign(designPath(""));
  return compileDesign(
    project === undefined ? dms.sources : [...dms.sources, project],
    dms,
  );
}

export interface ValueCheck {
  checked: number;
  same: number;
  differences: string[];
}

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

export function compiledDeclaration(
  css: string,
  selector: ":root" | ".dark",
  variable: string,
): string {
  const start = css.indexOf(`\n  ${selector} {\n`, css.indexOf("@layer dms"));
  const body = css.slice(start, css.indexOf("\n  }", start));
  return new RegExp(`${variable}: ([^;]+);`, "u").exec(body)?.[1] ?? "";
}
