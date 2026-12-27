import postcss, { type Root } from "postcss";
import { parseCssColor } from "../css-color";
import { variableName } from "../css-values";
import { DesignError } from "../design-error";
import { dmsDefaultDesign } from "../dms-default";
import { TOKEN_NAME } from "../token-documents";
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
import type { Reading } from "./json-values";
import {
  type ImportProposal,
  type ImportRow,
  refuseLongSource,
  targetPath,
  type Vocabulary,
} from "./proposal";
import { type Declared, declarations } from "./tailwind-rules";
import { paletteStep, Placer, recognize } from "./targets";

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

const SHADCN_RADIUS = "--radius";

function namespaceOf(name: string): Namespace | undefined {
  return NAMESPACES.filter(
    (namespace) =>
      name === `--${namespace}` || name.startsWith(`--${namespace}-`),
  ).reduce<Namespace | undefined>(
    (longest, namespace) =>
      longest === undefined || namespace.length > longest.length
        ? namespace
        : longest,
    undefined,
  );
}

function themePath(name: string): string {
  const namespace = namespaceOf(name);
  if (namespace === undefined) return name.slice(2);
  const rest = name.slice(namespace.length + 3);
  return rest === "" ? namespace : `${namespace}.${rest}`;
}

function readByNamespace(
  namespace: Namespace | undefined,
  text: string,
): Reading | undefined {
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
      return families === undefined || /\bvar\(/u.test(text)
        ? undefined
        : { value: { type: "fontFamily", value: families } };
    }
    case "font-weight": {
      const weight = parseNumber(text);
      return weight === undefined || weight < 1 || weight > 1000
        ? undefined
        : { value: { type: "fontWeight", value: weight } };
    }
    case "shadow":
    case "inset-shadow": {
      const layers = parseShadow(text);
      return layers === undefined
        ? undefined
        : { value: { type: "shadow", value: layers } };
    }
    case "ease": {
      const curve = parseCubicBezier(text);
      return curve === undefined
        ? undefined
        : { value: { type: "cubicBezier", value: curve } };
    }
    default:
      return undefined;
  }
}

function readValue(name: string, raw: string): Reading {
  const text = raw.trim();
  const byNamespace = readByNamespace(namespaceOf(name), text);
  if (byNamespace !== undefined) return byNamespace;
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
  const computed = evaluate(/^calc\((.*)\)$/u.exec(text)?.[1] ?? text);
  if (computed !== undefined)
    return "reason" in computed
      ? { kind: "invalid", reason: computed.reason }
      : {
          value: { type: "number", value: computed.value },
          note: "arithmetic of numbers, stored as its result",
        };
  if (/var\(|calc\(|color-mix\(|env\(/u.test(text))
    return {
      kind: "formula",
      reason: "a formula over other variables: the DMS keeps its own formulas",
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

/** The namespaces that have a variable of their own in `found`, such as `--color-red` for `color`. */
function namespacesWithMembers(
  found: readonly Declared[],
): ReadonlySet<Namespace> {
  return new Set(
    NAMESPACES.filter((namespace) =>
      found.some(({ declaration }) =>
        declaration.prop.startsWith(`--${namespace}-`),
      ),
    ),
  );
}

function bareNamespace(
  each: Declared,
  withMembers: ReadonlySet<Namespace>,
): string | undefined {
  const { prop } = each.declaration;
  const namespace = namespaceOf(prop);
  if (
    each.theme === undefined ||
    namespace === undefined ||
    prop !== `--${namespace}`
  )
    return undefined;
  return withMembers.has(namespace) ? namespace : undefined;
}

class TailwindReader {
  readonly #aliases = new Map<string, Declared>();

  constructor(
    readonly collector: Collector,
    private readonly withMembers: ReadonlySet<Namespace>,
    private readonly vocabulary: Vocabulary | undefined,
  ) {}

  read(each: Declared): void {
    const { prop, value } = each.declaration;
    const source = sourceName(each);
    const key = `${each.context} ${prop}`;
    const bare = bareNamespace(each, this.withMembers);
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
      else this.#aliases.set(key, each);
      return;
    }
    const read = readValue(prop, value);
    if ("kind" in read) {
      this.collector.skip(source, undefined, read.kind, read.reason);
      return;
    }
    this.#aliases.delete(key);
    const radius = this.vocabulary === "shadcn" && prop === SHADCN_RADIUS;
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
    for (const each of this.#aliases.values()) {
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

function defaultPaths(): string[] {
  return dmsDefaultDesign().sources.flatMap((source) =>
    source.layers.flatMap((layer) => layer.tokens.map(({ path }) => path)),
  );
}

function groupsOf(paths: readonly string[]): Set<string> {
  return new Set(
    paths.flatMap((path) => {
      const names = path.split(".");
      return names.slice(1).map((_, end) => names.slice(0, end + 1).join("."));
    }),
  );
}

function withoutGroups(
  rows: readonly ImportRow[],
  defaults: readonly string[],
): ImportRow[] {
  const placed = rows.flatMap(({ target }) =>
    target === undefined ? [] : [targetPath(target)],
  );
  const groups = groupsOf([...defaults, ...placed]);
  return rows.map((row) => {
    const path = row.target === undefined ? "" : targetPath(row.target);
    return groups.has(path)
      ? {
          ...row,
          target: undefined,
          confidence: 0,
          notes: [
            ...row.notes,
            `${path} is a group of other tokens, so it cannot be a token`,
          ],
        }
      : row;
  });
}

function placeTailwind(
  placer: Placer,
  known: ReadonlyMap<string, string>,
  id: string,
  type: TokenType,
): Placement {
  const meant = placer.known(id, id);
  if (meant !== undefined) return meant;
  const tone =
    id.startsWith("--color-") && type === "color"
      ? STEP.exec(id.slice("--color-".length))
      : null;
  const step =
    tone === null || known.has(`--color-${tone[1] ?? ""}`)
      ? undefined
      : paletteStep(["color", tone[1] ?? "", tone[2] ?? ""]);
  if (step !== undefined) return placer.palette(step);
  if (!TOKEN_NAME.test(id))
    return {
      target: undefined,
      confidence: 0,
      note: "no token takes this name: it holds more than letters, digits, - and _",
    };
  if (namespaceOf(id) !== undefined)
    return {
      target: { kind: "token", path: known.get(id) ?? themePath(id) },
      confidence: 1,
    };
  return placer.guess(id, id, type);
}

/**
 * Reads a Tailwind v4 CSS theme: the variables of its `@theme` blocks, and
 * the custom properties of `:root` and `.dark`, as shadcn/ui writes them.
 * `--color-<palette>-<step>` fills a palette, the other theme variables keep
 * their Tailwind names, and the shadcn names map onto the DMS variables and
 * roles. Animations, utility bindings, formulas and units outside DTCG are
 * left out with their reason. Throws a {@link DesignError} when the text is
 * not CSS or is longer than 16,000,000 characters.
 */
export function importTailwind(css: string): ImportProposal {
  refuseLongSource([css]);
  const collector = new Collector();
  const found = declarations(parseCss(css), collector);
  const vocabulary = recognize(
    found
      .filter((each) => each.theme === undefined)
      .map((each) => each.declaration.prop),
  );
  const reader = new TailwindReader(
    collector,
    namespacesWithMembers(found),
    vocabulary,
  );
  for (const each of found) reader.read(each);
  reader.linkAliases();
  const placer = new Placer(vocabulary);
  const defaults = defaultPaths();
  const known = new Map(defaults.map((path) => [variableName(path), path]));
  const { rows, leftovers } = collector.rows((id, type) =>
    placeTailwind(placer, known, id, type),
  );
  return {
    format: "tailwind",
    vocabulary,
    rows: withoutGroups(rows, defaults),
    roles: placer.roles(),
    leftovers,
  };
}
