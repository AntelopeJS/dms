import { z } from "zod";
import {
  COLOR_SPACES,
  type ColorValue,
  componentRangeError,
  srgbHex,
} from "./color";

/**
 * The DTCG token types the DMS compiles, each to one CSS value. The DTCG
 * `typography` type, and a `strokeStyle` written as a dash array, have no CSS
 * form here and are refused.
 */
export const TOKEN_TYPES = [
  "color",
  "dimension",
  "fontFamily",
  "fontWeight",
  "duration",
  "cubicBezier",
  "number",
  "shadow",
  "strokeStyle",
  "border",
  "transition",
  "gradient",
] as const;

/** One of {@link TOKEN_TYPES}. */
export type TokenType = (typeof TOKEN_TYPES)[number];

export const TYPES_WITHOUT_CSS = ["typography"] as const;

export const GRADIENT_MIN_STOPS = 2;

export const GRADIENT_MAX_STOPS = 8;

export const ALIAS = /^\{([\w-]+(?:\.[\w-]+)*)\}$/u;

/** The DTCG keywords of a `strokeStyle`. */
export const STROKE_STYLES = [
  "solid",
  "dashed",
  "dotted",
  "double",
  "groove",
  "ridge",
  "outset",
  "inset",
] as const;

/** One of {@link STROKE_STYLES}. */
export type StrokeStyle = (typeof STROKE_STYLES)[number];

const FONT_WEIGHT_KEYWORDS = [
  "thin",
  "hairline",
  "extra-light",
  "ultra-light",
  "light",
  "normal",
  "regular",
  "book",
  "medium",
  "semi-bold",
  "demi-bold",
  "bold",
  "extra-bold",
  "ultra-bold",
  "black",
  "heavy",
  "extra-black",
  "ultra-black",
] as const;

const FONT_WEIGHTS: Readonly<
  Record<(typeof FONT_WEIGHT_KEYWORDS)[number], number>
> = {
  thin: 100,
  hairline: 100,
  "extra-light": 200,
  "ultra-light": 200,
  light: 300,
  normal: 400,
  regular: 400,
  book: 400,
  medium: 500,
  "semi-bold": 600,
  "demi-bold": 600,
  bold: 700,
  "extra-bold": 800,
  "ultra-bold": 800,
  black: 900,
  heavy: 900,
  "extra-black": 950,
  "ultra-black": 950,
};

/** A length: a number of `px` or `rem`. */
export interface DimensionValue {
  readonly value: number;
  readonly unit: "px" | "rem";
}

/** A time: a number of `ms` or `s`. */
export interface DurationValue {
  readonly value: number;
  readonly unit: "ms" | "s";
}

/** The two control points of a cubic Bézier easing curve: `[x1, y1, x2, y2]`. */
export type CubicBezierValue = readonly [number, number, number, number];

/** One shadow; `inset` is false unless the source sets it. */
export interface ShadowLayer {
  readonly color: ColorValue;
  readonly offsetX: DimensionValue;
  readonly offsetY: DimensionValue;
  readonly blur: DimensionValue;
  readonly spread: DimensionValue;
  readonly inset: boolean;
}

/** A border: width, style and color. */
export interface BorderValue {
  readonly color: ColorValue;
  readonly width: DimensionValue;
  readonly style: StrokeStyle;
}

/** A transition: duration, delay and easing. */
export interface TransitionValue {
  readonly duration: DurationValue;
  readonly delay: DurationValue;
  readonly timingFunction: CubicBezierValue;
}

/** One stop of a gradient: a colour at a position from 0 to 1 along it. */
export interface GradientStop {
  readonly color: ColorValue;
  readonly position: number;
}

/**
 * The value of a resolved token of each type, with every alias replaced:
 * a font family is always a list, a font weight a number, a shadow a list of
 * layers, a gradient a list of stops.
 */
export interface TokenValues {
  readonly color: ColorValue;
  readonly dimension: DimensionValue;
  readonly fontFamily: readonly string[];
  readonly fontWeight: number;
  readonly duration: DurationValue;
  readonly cubicBezier: CubicBezierValue;
  readonly number: number;
  readonly shadow: readonly ShadowLayer[];
  readonly strokeStyle: StrokeStyle;
  readonly border: BorderValue;
  readonly transition: TransitionValue;
  readonly gradient: readonly GradientStop[];
}

/** A token type with its value. */
export type TypedValue = {
  readonly [T in TokenType]: {
    readonly type: T;
    readonly value: TokenValues[T];
  };
}[TokenType];

const alias = z.string().regex(ALIAS);
const component = z.union([z.number(), z.literal("none")]);

const color = z
  .strictObject({
    colorSpace: z.enum(COLOR_SPACES),
    components: z.tuple([component, component, component]),
    alpha: z.number().min(0).max(1).optional(),
    hex: z
      .string()
      .regex(/^#[\da-f]{6}$/iu)
      .optional(),
  })
  .superRefine((value, context) => {
    const range = componentRangeError(value);
    if (range !== undefined)
      context.addIssue({ code: "custom", message: range });
    if (value.colorSpace !== "srgb" || value.hex === undefined) return;
    const fromComponents = srgbHex(value.components);
    if (value.hex.toLowerCase() !== fromComponents) {
      context.addIssue({
        code: "custom",
        path: ["hex"],
        message: `${value.hex} does not match the components, which give ${fromComponents}`,
      });
    }
  });

const dimension = z.strictObject({
  value: z.number(),
  unit: z.enum(["px", "rem"]),
});

export const NEGATIVE_BLUR = "a shadow blur cannot be negative";

export const NEGATIVE_BORDER_WIDTH = "a border width cannot be negative";

const duration = z.strictObject({
  value: z.number(),
  unit: z.enum(["ms", "s"]),
});

const familyName = z
  .string()
  .min(1)
  .refine(
    (name) => !ALIAS.test(name),
    "a family name cannot be an alias: alias the whole token instead",
  );

const fontFamily = z.union([
  familyName.transform((name) => [name]),
  z.array(familyName).min(1),
]);

const fontWeight = z.union([
  z.number().min(1).max(1000),
  z.enum(FONT_WEIGHT_KEYWORDS).transform((keyword) => FONT_WEIGHTS[keyword]),
]);

const unitInterval = z.number().min(0).max(1);
const cubicBezier = z.tuple([
  unitInterval,
  z.number(),
  unitInterval,
  z.number(),
]);

const strokeStyle = z.enum(STROKE_STYLES);

export type RawShadowLayer = z.output<typeof shadowLayer>;

const shadowLayer = z.strictObject({
  color: alias.or(color),
  offsetX: alias.or(dimension),
  offsetY: alias.or(dimension),
  blur: alias.or(dimension.refine(({ value }) => value >= 0, NEGATIVE_BLUR)),
  spread: alias.or(dimension),
  inset: z.boolean().optional(),
});

export type RawGradientStop = z.output<typeof gradientStop>;

const GRADIENT_BOUND = `a gradient has ${GRADIENT_MIN_STOPS} to ${GRADIENT_MAX_STOPS} stops`;

export const GRADIENT_POSITION_BOUND =
  "a gradient stop position is a number from 0 to 1";

const gradientStop = z.strictObject({
  color: alias.or(color),
  position: alias.or(
    z.number().min(0, GRADIENT_POSITION_BOUND).max(1, GRADIENT_POSITION_BOUND),
  ),
});

const gradient = z
  .array(
    gradientStop,
    'a gradient is an array of stops, each { "color": ..., "position": ... }: CSS gradient text is not one',
  )
  .min(GRADIENT_MIN_STOPS, GRADIENT_BOUND)
  .max(GRADIENT_MAX_STOPS, GRADIENT_BOUND);

const VALUE_SCHEMAS = {
  color,
  dimension,
  fontFamily,
  fontWeight,
  duration,
  cubicBezier,
  number: z.number(),
  shadow: z.union([shadowLayer, z.array(alias.or(shadowLayer)).min(1)]),
  strokeStyle,
  border: z.strictObject({
    color: alias.or(color),
    width: alias.or(
      dimension.refine(({ value }) => value >= 0, NEGATIVE_BORDER_WIDTH),
    ),
    style: alias.or(strokeStyle),
  }),
  transition: z.strictObject({
    duration: alias.or(duration),
    delay: alias.or(duration),
    timingFunction: alias.or(cubicBezier),
  }),
  gradient,
};

export type RawValues = {
  readonly [T in TokenType]: z.output<(typeof VALUE_SCHEMAS)[T]>;
};

type LiteralSchemas = { readonly [T in TokenType]: z.ZodType<RawValues[T]> };

export const LITERAL_SCHEMAS: LiteralSchemas = VALUE_SCHEMAS;
