import { isJsonObject, isString, type JsonValue, property } from "../json";
import type { TokenType } from "../token-values";
import { evaluate, evaluateLength } from "./arithmetic";
import { Collector, type Placement } from "./collect";
import {
  FALLBACK_NOTE,
  parseFamilies,
  parseLength,
  parseNumber,
  withGenericFamily,
} from "./css-text";
import { type FoundToken, parseFile, walkTokens } from "./dtcg-tree";
import {
  isJsonList,
  isNumber,
  type Reading,
  readColor,
  readShadow,
} from "./json-values";
import {
  type ImportContext,
  type ImportProposal,
  MAX_DEPTH,
  refuseLongSource,
} from "./proposal";
import { paletteStep, Placer } from "./targets";

const TYPES = new Map<string, TokenType>([
  ["color", "color"],
  ["dimension", "dimension"],
  ["spacing", "dimension"],
  ["sizing", "dimension"],
  ["borderRadius", "dimension"],
  ["borderWidth", "dimension"],
  ["fontSizes", "dimension"],
  ["letterSpacing", "dimension"],
  ["paragraphSpacing", "dimension"],
  ["fontFamilies", "fontFamily"],
  ["fontFamily", "fontFamily"],
  ["fontWeights", "fontWeight"],
  ["fontWeight", "fontWeight"],
  ["lineHeights", "number"],
  ["opacity", "number"],
  ["number", "number"],
  ["boxShadow", "shadow"],
  ["shadow", "shadow"],
]);

const WEIGHTS = new Map([
  ["thin", 100],
  ["extralight", 200],
  ["light", 300],
  ["regular", 400],
  ["normal", 400],
  ["medium", 500],
  ["semibold", 600],
  ["bold", 700],
  ["extrabold", 800],
  ["black", 900],
]);

const REFERENCE = /\{([^{}]+)\}|\$([\w.-]+)/gu;
const WHOLE_REFERENCE = /^(?:\{([^{}]+)\}|\$([\w.-]+))$/u;
const HAS_REFERENCE = /\{[^{}]+\}|\$[\w.-]+/u;

const MAX_EXPANDED_LENGTH = 1024;

const MATH_NOTE = "math evaluated: the expression is not kept";

interface SetToken {
  readonly set: string;
  readonly context: ImportContext;
  readonly token: FoundToken;
}

type Expansion = { readonly themed: boolean } & (
  | { readonly text: string; readonly references: number }
  | { readonly failure: string }
);

const LOOP: Expansion = {
  failure: "its references loop back to it",
  themed: true,
};

const THEMES = ["light", "dark"] as const;

const THEME_WORD = /(?<![a-z])(light|dark)(?:mode|theme)?(?![a-z])/giu;

function contextOfSet(set: string): ImportContext {
  const words = set.replaceAll(/([a-z\d])([A-Z])/gu, "$1 $2");
  const named = [...words.matchAll(THEME_WORD)].map(([, theme]) =>
    theme?.toLowerCase(),
  );
  return THEMES.findLast((theme) => named.includes(theme)) ?? "base";
}

class Sets {
  readonly #byPath = new Map<string, SetToken>();
  readonly #expanded = new Map<ImportContext, Map<SetToken, Expansion>>();

  constructor(readonly tokens: readonly SetToken[]) {
    for (const each of tokens)
      this.#byPath.set(`${each.context}|${each.token.path.join(".")}`, each);
  }

  find(context: ImportContext, path: string): SetToken | undefined {
    return (
      this.#byPath.get(`${context}|${path}`) ??
      this.#byPath.get(`base|${path}`) ??
      this.#byPath.get(`light|${path}`)
    );
  }

  dependsOnTheme(each: SetToken): boolean {
    const { value } = each.token;
    return isString(value)
      ? this.expand("light", each, value).themed
      : this.#reachesTheme(value);
  }

  expand(context: ImportContext, each: SetToken, text: string): Expansion {
    const expanded = this.#expandedIn(context);
    const known = expanded.get(each);
    if (known !== undefined) return known;
    const expansion = this.resolve(context, text);
    expanded.set(each, expansion);
    return expansion;
  }

  resolve(context: ImportContext, text: string): Expansion {
    const expanded = this.#expandedIn(context);
    const open = new Set<SetToken>();
    const stack = this.#referenced(context, text);
    for (let top = stack.at(-1); top !== undefined; top = stack.at(-1)) {
      if (expanded.has(top.token)) stack.pop();
      else if (open.has(top.token)) {
        expanded.set(top.token, this.#substitute(context, top.text));
        stack.pop();
      } else {
        open.add(top.token);
        for (const next of this.#referenced(context, top.text))
          if (!expanded.has(next.token) && !open.has(next.token))
            stack.push(next);
      }
    }
    return this.#substitute(context, text);
  }

  #reachesTheme(value: JsonValue): boolean {
    if (isString(value)) return this.resolve("light", value).themed;
    if (isJsonList(value))
      return value.some((each) => this.#reachesTheme(each));
    return (
      isJsonObject(value) &&
      Object.values(value).some((each) => this.#reachesTheme(each))
    );
  }

  #expandedIn(context: ImportContext): Map<SetToken, Expansion> {
    const existing = this.#expanded.get(context);
    if (existing !== undefined) return existing;
    const expanded = new Map<SetToken, Expansion>();
    this.#expanded.set(context, expanded);
    return expanded;
  }

  #referenced(
    context: ImportContext,
    text: string,
  ): { token: SetToken; text: string }[] {
    const found = new Map<SetToken, string>();
    for (const [, braced, dollar] of text.matchAll(REFERENCE)) {
      const token = this.find(context, braced ?? dollar ?? "");
      if (token !== undefined && isString(token.token.value))
        found.set(token, token.token.value);
    }
    return [...found].map(([token, value]) => ({ token, text: value }));
  }

  #substitute(context: ImportContext, text: string): Expansion {
    const expanded = this.#expandedIn(context);
    let references = 0;
    let length = 0;
    let themed = false;
    let failure: string | undefined;
    const substituted = text.replaceAll(
      REFERENCE,
      (whole, braced?: string, dollar?: string) => {
        const path = braced ?? dollar ?? "";
        themed ||=
          this.#byPath.has(`light|${path}`) || this.#byPath.has(`dark|${path}`);
        const found =
          failure === undefined ? this.find(context, path) : undefined;
        if (found === undefined) return whole;
        const { value } = found.token;
        const inner: Expansion = isString(value)
          ? (expanded.get(found) ?? LOOP)
          : {
              text: isNumber(value) ? String(value) : whole,
              references: 0,
              themed: false,
            };
        themed ||= inner.themed;
        if ("failure" in inner) {
          failure = inner.failure;
          return whole;
        }
        references += 1 + inner.references;
        length += inner.text.length;
        if (references > MAX_DEPTH)
          failure = `follows more than ${MAX_DEPTH} references, the most an import reads`;
        else if (length > MAX_EXPANDED_LENGTH)
          failure = `expands to more than ${MAX_EXPANDED_LENGTH} characters through its references, the most an import reads`;
        if (failure !== undefined) return whole;
        return isMath(inner.text) ? `(${inner.text})` : inner.text;
      },
    );
    return failure === undefined
      ? { text: substituted, references, themed }
      : { failure, themed };
  }
}

function isMath(text: string): boolean {
  return (
    parseNumber(text) === undefined &&
    parseLength(text) === undefined &&
    (evaluate(text) ?? evaluateLength(text)) !== undefined
  );
}

function readDimension(text: string): Reading {
  if (/\s/u.test(text.trim()))
    return {
      kind: "invalid",
      reason: "a multi-value, which DTCG has no form for",
    };
  if (text.trim().endsWith("%"))
    return { kind: "unit", reason: "a percentage, outside DTCG's px and rem" };
  const length = parseLength(text);
  if (length !== undefined)
    return { value: { type: "dimension", value: length } };
  const number = parseNumber(text);
  return number === undefined
    ? {
        kind: "formula",
        reason: `${text.slice(0, 40)}: a Tokens Studio function, not a value`,
      }
    : {
        value: { type: "dimension", value: { value: number, unit: "px" } },
        note: "a unitless value read as px",
      };
}

function readLengthMath(text: string): Reading | undefined {
  const length = isMath(text) ? evaluateLength(text) : undefined;
  if (length === undefined) return undefined;
  return "reason" in length
    ? { kind: "invalid", reason: length.reason }
    : { value: { type: "dimension", value: length.value }, note: MATH_NOTE };
}

function readNumber(text: string): Reading {
  const percent = parseNumber(/^(-?[\d.]+)%$/u.exec(text.trim())?.[1] ?? "");
  if (percent !== undefined)
    return {
      value: { type: "number", value: percent / 100 },
      note: "a percentage read as a fraction",
    };
  const number = parseNumber(text);
  return number === undefined
    ? { kind: "invalid", reason: `${text.slice(0, 40)} is not a number` }
    : { value: { type: "number", value: number } };
}

function readText(type: TokenType, text: string): Reading {
  switch (type) {
    case "color":
      return readColor(text);
    case "dimension":
      return readDimension(text);
    case "number":
      return readNumber(text);
    case "fontFamily": {
      const families = parseFamilies(text);
      if (families === undefined)
        return { kind: "invalid", reason: "an empty font family" };
      const stack = withGenericFamily(families);
      return {
        value: { type: "fontFamily", value: stack },
        note: stack.length > families.length ? FALLBACK_NOTE : undefined,
      };
    }
    case "fontWeight": {
      const weight =
        WEIGHTS.get(text.toLowerCase().replaceAll(/[\s_-]/gu, "")) ??
        parseNumber(text);
      return weight === undefined || weight < 1 || weight > 1000
        ? {
            kind: "invalid",
            reason: `the font weight ${text.slice(0, 30)} is no number from 1 to 1000`,
          }
        : { value: { type: "fontWeight", value: weight } };
    }
    default:
      return { kind: "invalid", reason: `a ${type} written as text` };
  }
}

function resolveLayers(
  sets: Sets,
  context: ImportContext,
  value: JsonValue,
): JsonValue {
  if (isString(value)) {
    const expansion = sets.resolve(context, value);
    return "text" in expansion ? expansion.text : value;
  }
  if (isJsonList(value))
    return value.map((each) => resolveLayers(sets, context, each));
  if (!isJsonObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, each]) => [
      key,
      resolveLayers(sets, context, each),
    ]),
  );
}

function read(
  sets: Sets,
  each: SetToken,
  type: TokenType,
  context: ImportContext,
): Reading {
  const { value } = each.token;
  if (type === "shadow") {
    const resolved = resolveLayers(sets, context, value);
    if (JSON.stringify(resolved).includes("rgba(#"))
      return {
        kind: "formula",
        reason:
          "a color function over a reference (rgba({…}, a)): a formula, not a token",
      };
    const layers = readShadow(resolved);
    return layers === undefined
      ? { kind: "invalid", reason: "a shadow the DMS cannot read" }
      : { value: { type: "shadow", value: layers } };
  }
  if (isNumber(value)) return readText(type, String(value));
  if (!isString(value))
    return {
      kind: "invalid",
      reason: `a ${type} that is neither text nor a number`,
    };
  const expansion = sets.expand(context, each, value);
  if ("failure" in expansion)
    return { kind: "reference", reason: expansion.failure };
  const resolved = expansion.text;
  if (HAS_REFERENCE.test(resolved))
    return {
      kind: "reference",
      reason: "a reference to a token the import does not hold",
    };
  if (/^rgba?\(/iu.test(resolved) && resolved !== value)
    return {
      kind: "formula",
      reason:
        "a color function over a reference (rgba({…}, a)): a formula, not a token",
    };
  const length = type === "dimension" ? readLengthMath(resolved) : undefined;
  if (length !== undefined) return length;
  const computed = resolved === value ? undefined : evaluate(resolved);
  if (computed !== undefined && "reason" in computed)
    return { kind: "invalid", reason: computed.reason };
  const reading = readText(
    type,
    computed === undefined ? resolved : String(computed.value),
  );
  return computed !== undefined &&
    /[*/+]|\s-\s/u.test(value) &&
    "value" in reading
    ? { ...reading, note: MATH_NOTE }
    : reading;
}

function readings(
  sets: Sets,
  each: SetToken,
  type: TokenType,
): [ImportContext, Reading][] {
  if (each.context !== "base")
    return [[each.context, read(sets, each, type, each.context)]];
  const light = read(sets, each, type, "light");
  if (!sets.dependsOnTheme(each)) return [["base", light]];
  const path = each.token.path.join(".");
  const owned = THEMES.filter((theme) => sets.find(theme, path) === each).map(
    (theme): [ImportContext, Reading] => [
      theme,
      theme === "light" ? light : read(sets, each, type, theme),
    ],
  );
  if (owned.length === 0) return [["base", read(sets, each, type, "base")]];
  const same = JSON.stringify(light);
  return owned.length === THEMES.length &&
    owned.every(([, other]) => JSON.stringify(other) === same)
    ? [["base", light]]
    : owned;
}

function isModified({ type, extensions = {} }: FoundToken): boolean {
  const studio = property(extensions, "studio.tokens");
  return (
    type === "color" &&
    studio !== undefined &&
    isJsonObject(studio) &&
    property(studio, "modify") !== undefined
  );
}

function setTokens(json: JsonValue, legacyTokensStudio: boolean): SetToken[] {
  if (!isJsonObject(json)) return [];
  return Object.entries(json).flatMap(([set, tree]) =>
    set.startsWith("$")
      ? []
      : walkTokens(tree, legacyTokensStudio).map((token) => ({
          set,
          context: contextOfSet(set),
          token,
        })),
  );
}

/**
 * Reads a Tokens Studio export, in its DTCG form (`$value`, `$type`) or its
 * legacy form (`value`, `type`): each token set applies under every input,
 * or under light or dark when its name says so. References become aliases,
 * math is evaluated (once per theme when it reads a token each theme
 * defines), and Tokens Studio's types map onto the DTCG ones; its
 * composite types (typography, composition, border), modified colors and color
 * functions over references are left out with their reason. Names are scored, since Tokens
 * Studio has no fixed vocabulary. Throws a `DesignError` when the text
 * is not JSON or is longer than 16,000,000 characters.
 */
export function importTokensStudio(text: string): ImportProposal {
  refuseLongSource([text]);
  const json = parseFile("tokens.json", text);
  const legacyTokensStudio = !text.includes('"$value"');
  const tokens = setTokens(json, legacyTokensStudio);
  const sets = new Sets(tokens.filter((each) => !isModified(each.token)));
  const collector = new Collector();
  const ids = new Set(sets.tokens.map((each) => each.token.path.join(".")));
  for (const each of tokens) {
    const id = each.token.path.join(".");
    const source = `${each.set}: ${id}`;
    const type = TYPES.get(each.token.type ?? "");
    if (type === undefined) {
      collector.skip(
        source,
        each.set,
        "type",
        each.token.type === "gradient"
          ? "a Tokens Studio gradient token: an import does not read stops, so write a gradient token by hand"
          : `a Tokens Studio ${each.token.type ?? "untyped"} token: a composite the DMS keeps as separate tokens`,
      );
      continue;
    }
    if (isModified(each.token)) {
      collector.skip(
        source,
        each.set,
        "formula",
        "a color with a Tokens Studio modifier, such as lighten or alpha: a formula, not a token",
      );
      continue;
    }
    const whole = isString(each.token.value)
      ? WHOLE_REFERENCE.exec(each.token.value.trim())
      : null;
    const target = whole === null ? undefined : (whole[1] ?? whole[2] ?? "");
    if (target !== undefined && ids.has(target)) {
      collector.alias(id, each.context, target, each.set);
      continue;
    }
    for (const [context, reading] of readings(sets, each, type)) {
      if ("kind" in reading)
        collector.skip(source, each.set, reading.kind, reading.reason);
      else
        collector.literal(id, context, reading.value, each.set, reading.note);
    }
  }
  const placer = new Placer(undefined);
  const place = (id: string, type: TokenType): Placement => {
    const step = type === "color" ? paletteStep(id.split(".")) : undefined;
    return step === undefined
      ? placer.guess(id, id, type)
      : placer.palette(step);
  };
  const { rows, leftovers } = collector.rows(place);
  return {
    format: "tokens-studio",
    vocabulary: undefined,
    rows,
    roles: placer.roles(),
    leftovers,
  };
}
