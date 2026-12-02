import postcss, {
  AtRule,
  type Container,
  Declaration,
  type Root,
  Rule,
} from "postcss";
import { parseCssColor } from "../css-color";
import { DesignError } from "../design-error";
import type { TokenType, TypedValue } from "../token-values";
import { evaluate } from "./arithmetic";
import { Collector, type Placement } from "./collect";
import {
  parseCubicBezier,
  parseDuration,
  parseFamilies,
  parseLength,
  parseNumber,
  parseShadow,
} from "./css-text";
import type { ImportContext, ImportProposal, Vocabulary } from "./proposal";
import { paletteStep, Placer, recognize, SHADCN_RADIUS } from "./targets";

/** The Tailwind v4 theme namespaces, longest first so `--font-weight-*` is not read as `--font-*`. */
const NAMESPACES = [
  "inset-shadow",
  "drop-shadow",
  "text-shadow",
  "font-weight",
  "breakpoint",
  "perspective",
  "container",
  "tracking",
  "leading",
  "spacing",
  "default",
  "animate",
  "aspect",
  "shadow",
  "radius",
  "color",
  "font",
  "text",
  "blur",
  "ease",
] as const;

type Namespace = (typeof NAMESPACES)[number];

const STEP = /^(.+)-(50|[1-9]00|950)$/u;
const ALIAS = /^(?:var|--theme)\(\s*(--[\w-]+)\s*(?:,[^()]*)?\)$/u;

interface Read {
  readonly value?: TypedValue;
  readonly note?: string;
  readonly kind?: "not-a-token" | "formula" | "unit" | "invalid";
  readonly reason?: string;
}

function namespaceOf(name: string): Namespace | undefined {
  return NAMESPACES.find(
    (namespace) =>
      name === `--${namespace}` || name.startsWith(`--${namespace}-`),
  );
}

function themePath(name: string): string {
  const namespace = namespaceOf(name);
  if (namespace === undefined) return name.slice(2);
  const rest = name.slice(namespace.length + 3);
  return rest === "" ? namespace : `${namespace}.${rest}`;
}

function readByNamespace(namespace: Namespace | undefined, text: string): Read {
  switch (namespace) {
    case "animate":
      return {
        kind: "not-a-token",
        reason:
          "an animation shorthand that needs its @keyframes: not a design token",
      };
    case "drop-shadow":
      return {
        kind: "invalid",
        reason:
          "a drop-shadow() filter takes no spread, which a DTCG shadow always writes",
      };
    case "text-shadow":
      return {
        kind: "invalid",
        reason:
          "a text-shadow takes no spread, which a DTCG shadow always writes",
      };
    case "font": {
      const families = parseFamilies(text);
      return families === undefined
        ? {}
        : { value: { type: "fontFamily", value: families } };
    }
    case "font-weight": {
      const weight = parseNumber(text);
      return weight === undefined || weight < 1 || weight > 1000
        ? {}
        : { value: { type: "fontWeight", value: weight } };
    }
    case "shadow":
    case "inset-shadow": {
      const layers = parseShadow(text);
      return layers === undefined
        ? {}
        : { value: { type: "shadow", value: layers } };
    }
    case "ease": {
      const curve = parseCubicBezier(text);
      return curve === undefined
        ? {}
        : { value: { type: "cubicBezier", value: curve } };
    }
    default:
      return {};
  }
}

function readValue(name: string, raw: string): Read {
  const text = raw.trim();
  const byNamespace = readByNamespace(namespaceOf(name), text);
  if (byNamespace.value !== undefined || byNamespace.kind !== undefined)
    return byNamespace;
  const color = parseCssColor(text);
  if (color !== undefined) return { value: { type: "color", value: color } };
  const length = parseLength(text);
  if (length !== undefined)
    return { value: { type: "dimension", value: length } };
  const duration = parseDuration(text);
  if (duration !== undefined)
    return { value: { type: "duration", value: duration } };
  const curve = parseCubicBezier(text);
  if (curve !== undefined)
    return { value: { type: "cubicBezier", value: curve } };
  const number = parseNumber(text);
  if (number !== undefined) return { value: { type: "number", value: number } };
  const ratio = /^([\d.]+)\s*\/\s*([\d.]+)$/u.exec(text);
  if (ratio !== null) {
    const value = evaluate(`${ratio[1]} / ${ratio[2]}`);
    if (value !== undefined)
      return {
        value: { type: "number", value },
        note: "a ratio a / b, stored as its number",
      };
  }
  const calc = /^calc\((.*)\)$/u.exec(text)?.[1];
  const computed = calc === undefined ? undefined : evaluate(calc);
  if (computed !== undefined)
    return {
      value: { type: "number", value: computed },
      note: "a calc() of numbers, stored as its result",
    };
  if (/var\(|calc\(|color-mix\(|env\(/u.test(text))
    return {
      kind: "formula",
      reason:
        "a formula over other variables: the DMS formulas stay its own (D27)",
    };
  if (/^[+-]?[\d.]+(?:em|ch|ex|vh|vw|%)$/u.test(text))
    return {
      kind: "unit",
      reason: "a unit outside DTCG, which has px and rem",
    };
  return {
    kind: "invalid",
    reason: `"${text.slice(0, 40)}" is not a value the DMS can type`,
  };
}

function contextOf(rule: Rule): "light" | "dark" | undefined {
  const selectors = rule.selectors.map((selector) => selector.trim());
  const parent = rule.parent;
  const inDarkMedia =
    parent instanceof AtRule &&
    parent.name === "media" &&
    /prefers-color-scheme:\s*dark/u.test(parent.params);
  if (
    selectors.every((selector) => [":root", ":host", "html"].includes(selector))
  )
    return inDarkMedia ? "dark" : "light";
  if (
    selectors.every((selector) =>
      /^(?::root|html)?\.dark$|^\[data-theme=["']?dark["']?\]$/u.test(selector),
    )
  )
    return "dark";
  return undefined;
}

interface Declared {
  readonly declaration: Declaration;
  readonly context: ImportContext;
  readonly theme: "inline" | "theme" | undefined;
}

function keyframes(collector: Collector, rule: AtRule): void {
  collector.skip(
    `@keyframes ${rule.params}`,
    undefined,
    "not-a-token",
    "animation keyframes: not a design token",
  );
}

function visit(
  container: Container,
  collector: Collector,
  found: Declared[],
): void {
  container.each((node) => {
    if (node instanceof AtRule) {
      if (node.name === "keyframes") keyframes(collector, node);
      else if (node.name === "theme") {
        const theme = /\binline\b/u.test(node.params) ? "inline" : "theme";
        node.each((child) => {
          if (child instanceof Declaration && child.prop.startsWith("--"))
            found.push({ declaration: child, context: "base", theme });
          if (child instanceof AtRule && child.name === "keyframes")
            keyframes(collector, child);
        });
      } else visit(node, collector, found);
      return;
    }
    if (!(node instanceof Rule)) return;
    const context = contextOf(node);
    if (context === undefined) return;
    node.each((child) => {
      if (child instanceof Declaration && child.prop.startsWith("--"))
        found.push({ declaration: child, context, theme: undefined });
    });
  });
}

function declarations(root: Root, collector: Collector): Declared[] {
  const found: Declared[] = [];
  visit(root, collector, found);
  const darkNames = new Set(
    found
      .filter((each) => each.context === "dark")
      .map((each) => each.declaration.prop),
  );
  return found.map((each) =>
    each.context === "light" && !darkNames.has(each.declaration.prop)
      ? { ...each, context: "base" }
      : each,
  );
}

function halved(value: TypedValue): TypedValue {
  return value.type === "dimension"
    ? {
        type: "dimension",
        value: { ...value.value, value: value.value.value / 2 },
      }
    : value;
}

function parseCss(css: string): Root {
  try {
    return postcss.parse(css);
  } catch (error) {
    throw new DesignError([
      {
        message: `is not CSS: ${error instanceof Error ? error.message : "it does not parse"}`,
      },
    ]);
  }
}

function sourceName(each: Declared): string {
  const { prop } = each.declaration;
  if (each.context === "base") return prop;
  return `${each.context === "dark" ? ".dark" : ":root"} ${prop}`;
}

function bareNamespace(
  each: Declared,
  found: readonly Declared[],
): string | undefined {
  const { prop } = each.declaration;
  const namespace = namespaceOf(prop);
  if (
    each.theme === undefined ||
    namespace === undefined ||
    prop !== `--${namespace}`
  )
    return undefined;
  return found.some((other) => other.declaration.prop.startsWith(`${prop}-`))
    ? namespace
    : undefined;
}

class TailwindReader {
  readonly #aliases: Declared[] = [];

  constructor(
    readonly collector: Collector,
    private readonly found: readonly Declared[],
    private readonly vocabulary: Vocabulary | undefined,
  ) {}

  read(each: Declared): void {
    const { prop, value } = each.declaration;
    const source = sourceName(each);
    const bare = bareNamespace(each, this.found);
    if (bare !== undefined) {
      this.collector.skip(
        source,
        undefined,
        "invalid",
        `Tailwind's value for the bare ${bare} utility: a value of the group ${bare} itself, which DTCG writes as $root and the DMS does not read`,
      );
      return;
    }
    if (value.trim() === "initial") {
      this.collector.skip(
        source,
        undefined,
        "not-a-token",
        "a reset of Tailwind's defaults, not a value",
      );
      return;
    }
    if (ALIAS.test(value.trim())) {
      if (each.theme === "inline")
        this.collector.skip(
          source,
          undefined,
          "binding",
          `binds a Tailwind utility to ${value.trim()}: the DMS binds its own utilities`,
        );
      else this.#aliases.push(each);
      return;
    }
    const read = readValue(prop, value);
    if (read.value === undefined) {
      this.collector.skip(
        source,
        undefined,
        read.kind ?? "invalid",
        read.reason ?? "not a value",
      );
      return;
    }
    const radius =
      this.vocabulary === "shadcn" && prop === `--${SHADCN_RADIUS}`;
    this.collector.literal(
      prop,
      each.context,
      radius ? halved(read.value) : read.value,
      undefined,
      radius
        ? "shadcn's --radius is its lg radius: halved into the Nuxt UI base unit"
        : read.note,
    );
  }

  linkAliases(): void {
    for (const each of this.#aliases) {
      const { prop, value } = each.declaration;
      const target = ALIAS.exec(value.trim())?.[1] ?? "";
      if (this.collector.has(target))
        this.collector.alias(prop, each.context, target, undefined);
      else
        this.collector.skip(
          prop,
          undefined,
          "reference",
          `${value.trim()} names ${target}, which the CSS does not declare`,
        );
    }
  }
}

function placeTailwind(placer: Placer, id: string, type: TokenType): Placement {
  const known = placer.known(id, id);
  if (known !== undefined) return known;
  if (
    placer.vocabulary === "shadcn" &&
    id === `--${SHADCN_RADIUS}` &&
    type === "dimension"
  )
    return { target: { kind: "token", path: "ui.radius" }, confidence: 1 };
  const tone =
    id.startsWith("--color-") && type === "color"
      ? STEP.exec(id.slice("--color-".length))
      : null;
  const step =
    tone === null
      ? undefined
      : paletteStep(["color", tone[1] ?? "", tone[2] ?? ""]);
  if (step !== undefined) return placer.palette(step);
  if (namespaceOf(id) !== undefined)
    return { target: { kind: "token", path: themePath(id) }, confidence: 1 };
  return placer.guess(id, id, type);
}

/**
 * Reads a Tailwind v4 CSS theme: the variables of its `@theme` blocks, and
 * the custom properties of `:root` and `.dark`, as shadcn/ui writes them.
 * `--color-<palette>-<step>` fills a palette, the other theme variables keep
 * their Tailwind names, and the shadcn names map onto the DMS variables and
 * roles. Animations, utility bindings, formulas and units outside DTCG are
 * left out with their reason. Throws a {@link DesignError} when the text is
 * not CSS.
 */
export function importTailwind(css: string): ImportProposal {
  const collector = new Collector();
  const found = declarations(parseCss(css), collector);
  const vocabulary = recognize(
    found
      .filter((each) => each.theme === undefined)
      .map((each) => each.declaration.prop),
  );
  const reader = new TailwindReader(collector, found, vocabulary);
  for (const each of found) reader.read(each);
  reader.linkAliases();
  const placer = new Placer(vocabulary);
  const { rows, leftovers } = collector.rows((id, type) =>
    placeTailwind(placer, id, type),
  );
  return {
    format: "tailwind",
    vocabulary,
    rows,
    roles: placer.roles(),
    leftovers,
  };
}
