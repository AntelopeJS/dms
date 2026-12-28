import { isJsonObject, isString, type JsonValue } from "../json";
import { LITERAL_SCHEMAS, type TokenType } from "../token-values";
import { evaluate, evaluateLength, SPACED_NEGATIVE } from "./arithmetic";
import {
  FALLBACK_NOTE,
  parseCubicBezier,
  parseDuration,
  parseFamilies,
  parseLength,
  parseNumber,
  withGenericFamily,
} from "./css-text";
import { isJsonList, type Reading, readColor } from "./json-values";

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

export const HAS_REFERENCE = /\{[^{}]+\}|\$[\w.-]+/u;

export const UNRESOLVED: Reading = {
  kind: "reference",
  reason: "a reference to a token the import does not hold",
};

const MATH_NOTE = "math evaluated: the expression is not kept";

export function isMath(text: string): boolean {
  return (
    parseNumber(text) === undefined &&
    parseLength(text) === undefined &&
    (evaluate(text) ?? evaluateLength(text)) !== undefined
  );
}

const MEASURE =
  /(?<![\d.])((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(%|[a-z]+\b)/giu;

/** Why a length, or math on lengths, has no value in one unit of DTCG; undefined for any other text. */
function refusedUnits(text: string): Reading | undefined {
  const units = new Set(
    [...text.matchAll(MEASURE)].map(([, , unit = ""]) => unit.toLowerCase()),
  );
  if (
    units.size === 0 ||
    SPACED_NEGATIVE.test(text) ||
    evaluate(text.replaceAll(MEASURE, "$1")) === undefined
  )
    return undefined;
  const foreign = [...units].find((unit) => unit !== "px" && unit !== "rem");
  if (foreign !== undefined)
    return {
      kind: "unit",
      reason: `${foreign === "%" ? "a percentage" : `a length in ${foreign}`}, outside DTCG's px and rem`,
    };
  return {
    kind: "invalid",
    reason:
      units.size > 1
        ? "math that mixes rem and px, which gives no length"
        : "math whose result is no length",
  };
}

function readDimension(text: string): Reading {
  const length = parseLength(text);
  if (length !== undefined)
    return { value: { type: "dimension", value: length } };
  const refused = refusedUnits(text);
  if (refused !== undefined) return refused;
  if (/\s/u.test(text.trim()))
    return {
      kind: "invalid",
      reason: "a multi-value, which DTCG has no form for",
    };
  if (text.trim().endsWith("%"))
    return { kind: "unit", reason: "a percentage, outside DTCG's px and rem" };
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

const PERCENTAGE = /(?<![\d.])((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)%/giu;

function parsePercentage(text: string): number | undefined {
  return parseNumber(/^(-?[\d.]+)%$/u.exec(text.trim())?.[1] ?? "");
}

function readNumber(text: string): Reading {
  const percent = parsePercentage(text);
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

export function readText(type: TokenType, text: string): Reading {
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
    case "duration": {
      const duration = parseDuration(text);
      return duration === undefined
        ? {
            kind: "invalid",
            reason: `${text.slice(0, 40)} is not a duration in ms or s`,
          }
        : { value: { type: "duration", value: duration } };
    }
    case "cubicBezier": {
      const curve = parseCubicBezier(text);
      return curve === undefined
        ? {
            kind: "invalid",
            reason: `${text.slice(0, 40)} is not a cubic-bezier() curve`,
          }
        : { value: { type: "cubicBezier", value: curve } };
    }
    default:
      return { kind: "invalid", reason: `a ${type} written as text` };
  }
}

function withNumbers(value: JsonValue): JsonValue {
  const numberIn = (part: JsonValue): JsonValue =>
    isString(part) ? (parseNumber(part) ?? part) : part;
  if (isJsonList(value)) return value.map(numberIn);
  if (!isJsonObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, part]) => [key, numberIn(part)]),
  );
}

export function readMotion(
  type: "duration" | "cubicBezier",
  resolved: JsonValue,
): Reading {
  const parts = isJsonObject(resolved) ? Object.values(resolved) : resolved;
  if (
    isJsonList(parts) &&
    parts.some((part) => isString(part) && HAS_REFERENCE.test(part))
  )
    return UNRESOLVED;
  const value = withNumbers(resolved);
  if (type === "duration") {
    const { data } = LITERAL_SCHEMAS.duration.safeParse(value);
    return data === undefined
      ? { kind: "invalid", reason: "a duration DTCG refuses" }
      : { value: { type, value: data } };
  }
  const { data } = LITERAL_SCHEMAS.cubicBezier.safeParse(value);
  return data === undefined
    ? { kind: "invalid", reason: "a cubicBezier DTCG refuses" }
    : { value: { type, value: data } };
}

/** Reads a text whose references are replaced, its math evaluated; `isExpanded` when it held one. */
export function readResolved(
  type: TokenType,
  resolved: string,
  isExpanded: boolean,
): Reading {
  const length = type === "dimension" ? readLengthMath(resolved) : undefined;
  if (length !== undefined) return length;
  const math =
    type === "number" && parsePercentage(resolved) === undefined
      ? resolved.replaceAll(PERCENTAGE, "($1/100)")
      : resolved;
  const isList = !isExpanded && SPACED_NEGATIVE.test(resolved);
  const computed = isMath(math) && !isList ? evaluate(math) : undefined;
  if (computed !== undefined && "reason" in computed)
    return { kind: "invalid", reason: computed.reason };
  const reading = readText(
    type,
    computed === undefined ? resolved : String(computed.value),
  );
  return computed !== undefined && "value" in reading
    ? { ...reading, note: MATH_NOTE }
    : reading;
}
