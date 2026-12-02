import { parseCssColor } from "../css-color";
import { isJsonObject, isString, type JsonValue, property } from "../json";
import {
  type DimensionValue,
  LITERAL_SCHEMAS,
  type ShadowLayer,
  type TypedValue,
} from "../token-values";
import { parseLength, parseShadow } from "./css-text";
import type { LeftoverKind } from "./proposal";

/** What an importer made of a value: a typed value with what it changed, or the reason it left it out. */
export type Reading =
  | { readonly value: TypedValue; readonly note?: string }
  | { readonly kind: LeftoverKind; readonly reason: string };

/** A JSON array. */
export function isJsonList(
  value: JsonValue | undefined,
): value is readonly JsonValue[] {
  return Array.isArray(value);
}

/** A JSON number. */
export function isNumber(value: JsonValue | undefined): value is number {
  return typeof value === "number";
}

function quoted(value: JsonValue): string {
  return JSON.stringify(value).slice(0, 40);
}

/** A color written as CSS text or as a DTCG color object, its hex lowercased and an alpha of 1 dropped. */
export function readColor(value: JsonValue): Reading {
  if (isString(value)) {
    const color = parseCssColor(value);
    return color === undefined
      ? { kind: "invalid", reason: `the color ${quoted(value)} does not parse` }
      : {
          value: { type: "color", value: color },
          note: "a color string read as a DTCG color",
        };
  }
  if (!isJsonObject(value))
    return {
      kind: "invalid",
      reason: `the color ${quoted(value)} is neither text nor a color object`,
    };
  const hex = property(value, "hex");
  const parsed = LITERAL_SCHEMAS.color.safeParse({
    ...value,
    hex: isString(hex) ? hex.toLowerCase() : hex,
    alpha:
      property(value, "alpha") === 1 ? undefined : property(value, "alpha"),
  });
  return parsed.success
    ? { value: { type: "color", value: parsed.data } }
    : {
        kind: "invalid",
        reason: `a color object DTCG refuses: ${parsed.error.issues[0]?.message ?? "it does not parse"}`,
      };
}

/** A length written as a DTCG object, as CSS text in px or rem, or as a number of px. */
export function readLength(
  value: JsonValue | undefined,
): DimensionValue | undefined {
  if (value === undefined) return undefined;
  if (isNumber(value)) return { value, unit: "px" };
  if (isString(value)) return parseLength(value) ?? parseLength(`${value}px`);
  const parsed = LITERAL_SCHEMAS.dimension.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

const NO_LENGTH: DimensionValue = { value: 0, unit: "px" };

function shadowLayer(layer: JsonValue): ShadowLayer | undefined {
  if (!isJsonObject(layer)) return undefined;
  const color = property(layer, "color");
  const reading = color === undefined ? undefined : readColor(color);
  const offsetX = readLength(
    property(layer, "offsetX") ?? property(layer, "x"),
  );
  const offsetY = readLength(
    property(layer, "offsetY") ?? property(layer, "y"),
  );
  if (
    reading === undefined ||
    !("value" in reading) ||
    reading.value.type !== "color"
  )
    return undefined;
  if (offsetX === undefined || offsetY === undefined) return undefined;
  const blur = property(layer, "blur");
  const spread = property(layer, "spread");
  const readBlur = blur === undefined ? NO_LENGTH : readLength(blur);
  const readSpread = spread === undefined ? NO_LENGTH : readLength(spread);
  if (readBlur === undefined || readSpread === undefined) return undefined;
  return {
    color: reading.value.value,
    offsetX,
    offsetY,
    blur: readBlur,
    spread: readSpread,
    inset:
      property(layer, "inset") === true ||
      property(layer, "type") === "innerShadow",
  };
}

/** A shadow written as CSS text, or as one layer object or a list of them, Figma and Tokens Studio keys included. */
export function readShadow(value: JsonValue): ShadowLayer[] | undefined {
  if (isString(value)) return parseShadow(value);
  const layers = (isJsonList(value) ? value : [value]).map(shadowLayer);
  return layers.length > 0 && layers.every((layer) => layer !== undefined)
    ? layers.filter((layer) => layer !== undefined)
    : undefined;
}
