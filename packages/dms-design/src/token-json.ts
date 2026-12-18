import type { ColorValue } from "./color";
import type { JsonObject, JsonValue } from "./json";
import type {
  CubicBezierValue,
  DimensionValue,
  DurationValue,
  ShadowLayer,
  TypedValue,
} from "./token-values";

type Field = readonly [string, JsonValue | undefined];

function isSet(field: Field): field is readonly [string, JsonValue] {
  return field[1] !== undefined;
}

export function compact(fields: readonly Field[]): JsonObject {
  return Object.fromEntries(fields.filter(isSet));
}

function color({ colorSpace, components, alpha, hex }: ColorValue): JsonObject {
  return compact([
    ["colorSpace", colorSpace],
    ["components", [...components]],
    ["alpha", alpha],
    ["hex", hex],
  ]);
}

function length({ value, unit }: DimensionValue | DurationValue): JsonObject {
  return { value, unit };
}

function curve(points: CubicBezierValue): JsonValue {
  return [...points];
}

function shadowLayer(layer: ShadowLayer): JsonObject {
  return compact([
    ["color", color(layer.color)],
    ["offsetX", length(layer.offsetX)],
    ["offsetY", length(layer.offsetY)],
    ["blur", length(layer.blur)],
    ["spread", length(layer.spread)],
    ["inset", layer.inset ? true : undefined],
  ]);
}

export function dtcgValue(typed: TypedValue): JsonValue {
  switch (typed.type) {
    case "color":
      return color(typed.value);
    case "dimension":
    case "duration":
      return length(typed.value);
    case "fontFamily":
      return [...typed.value];
    case "fontWeight":
    case "number":
    case "strokeStyle":
      return typed.value;
    case "cubicBezier":
      return curve(typed.value);
    case "shadow":
      return typed.value.length === 1 && typed.value[0] !== undefined
        ? shadowLayer(typed.value[0])
        : typed.value.map(shadowLayer);
    case "border":
      return {
        color: color(typed.value.color),
        width: length(typed.value.width),
        style: typed.value.style,
      };
    case "transition":
      return {
        duration: length(typed.value.duration),
        delay: length(typed.value.delay),
        timingFunction: curve(typed.value.timingFunction),
      };
    case "gradient":
      return typed.value.map((stop) => ({
        color: color(stop.color),
        position: stop.position,
      }));
  }
}
