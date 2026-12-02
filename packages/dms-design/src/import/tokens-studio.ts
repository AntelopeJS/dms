import { isJsonObject, isString, type JsonValue } from "../json";
import type { TokenType } from "../token-values";
import { evaluate } from "./arithmetic";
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
import { type ImportContext, type ImportProposal, MAX_DEPTH } from "./proposal";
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

interface SetToken {
  readonly set: string;
  readonly context: ImportContext;
  readonly token: FoundToken;
}

function contextOfSet(set: string): ImportContext {
  if (/dark/iu.test(set)) return "dark";
  return /light/iu.test(set) ? "light" : "base";
}

class Sets {
  readonly #byPath = new Map<string, SetToken>();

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

  resolve(context: ImportContext, text: string): string | undefined {
    let left = MAX_DEPTH;
    const expand = (part: string): string | undefined => {
      let exhausted = false;
      const expanded = part.replaceAll(
        REFERENCE,
        (whole, braced?: string, dollar?: string) => {
          const found = exhausted
            ? undefined
            : this.find(context, braced ?? dollar ?? "");
          if (found === undefined) return whole;
          left--;
          const value = found.token.value;
          const inner =
            left < 0
              ? undefined
              : isString(value)
                ? expand(value)
                : isNumber(value)
                  ? String(value)
                  : whole;
          if (inner === undefined) {
            exhausted = true;
            return whole;
          }
          return evaluate(inner) === undefined ||
            parseNumber(inner) !== undefined
            ? inner
            : `(${inner})`;
        },
      );
      return exhausted ? undefined : expanded;
    };
    return expand(text);
  }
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

function readNumber(text: string): Reading {
  const percent = /^(-?[\d.]+)%$/u.exec(text.trim())?.[1];
  if (percent !== undefined)
    return {
      value: { type: "number", value: Number(percent) / 100 },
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
      return weight === undefined
        ? {
            kind: "invalid",
            reason: `the font weight ${text.slice(0, 30)} has no number`,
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
  if (isString(value)) return sets.resolve(context, value) ?? value;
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

function read(sets: Sets, each: SetToken, type: TokenType): Reading {
  const { value } = each.token;
  if (type === "shadow") {
    const resolved = resolveLayers(sets, each.context, value);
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
  const resolved = sets.resolve(each.context, value);
  if (resolved === undefined)
    return {
      kind: "reference",
      reason: `follows more than ${MAX_DEPTH} references, the most an import reads: they loop or fan out`,
    };
  if (HAS_REFERENCE.test(resolved))
    return {
      kind: "reference",
      reason: "a reference to a token outside the export",
    };
  if (/^rgba?\(/iu.test(resolved) && resolved !== value)
    return {
      kind: "formula",
      reason:
        "a color function over a reference (rgba({…}, a)): a formula, not a token",
    };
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
    ? { ...reading, note: "math evaluated: the expression is not kept" }
    : reading;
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
 * math is evaluated, and Tokens Studio's types map onto the DTCG ones; its
 * composite types (typography, composition, border) and color functions over
 * references are left out with their reason. Names are scored, since Tokens
 * Studio has no fixed vocabulary.
 */
export function importTokensStudio(text: string): ImportProposal {
  const json = parseFile("tokens.json", text);
  const legacyTokensStudio = !text.includes('"$value"');
  const sets = new Sets(setTokens(json, legacyTokensStudio));
  const collector = new Collector();
  const ids = new Set(sets.tokens.map((each) => each.token.path.join(".")));
  for (const each of sets.tokens) {
    const id = each.token.path.join(".");
    const source = `${each.set}: ${id}`;
    const type = TYPES.get(each.token.type ?? "");
    if (type === undefined) {
      collector.skip(
        source,
        each.set,
        "type",
        `a Tokens Studio ${each.token.type ?? "untyped"} token: a composite the DMS keeps as separate tokens`,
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
    const reading = read(sets, each, type);
    if ("kind" in reading)
      collector.skip(source, each.set, reading.kind, reading.reason);
    else
      collector.literal(
        id,
        each.context,
        reading.value,
        each.set,
        reading.note,
      );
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
