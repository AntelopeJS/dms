import {
  type ColorComponent,
  type ColorSpace,
  type ColorValue,
  componentRangeError,
  srgbHex,
} from "./color";

type Components = readonly [ColorComponent, ColorComponent, ColorComponent];

type ValueAtFullPercent = readonly [number, number, number];

interface ColorFunction {
  readonly space: ColorSpace;
  readonly fullPercent: ValueAtFullPercent;
  readonly hue?: number;
}

const FUNCTIONS = new Map<string, ColorFunction>([
  ["rgb", { space: "srgb", fullPercent: [1, 1, 1] }],
  ["rgba", { space: "srgb", fullPercent: [1, 1, 1] }],
  ["hsl", { space: "hsl", fullPercent: [0, 100, 100], hue: 0 }],
  ["hsla", { space: "hsl", fullPercent: [0, 100, 100], hue: 0 }],
  ["hwb", { space: "hwb", fullPercent: [0, 100, 100], hue: 0 }],
  ["lab", { space: "lab", fullPercent: [100, 125, 125] }],
  ["lch", { space: "lch", fullPercent: [100, 150, 0], hue: 2 }],
  ["oklab", { space: "oklab", fullPercent: [1, 0.4, 0.4] }],
  ["oklch", { space: "oklch", fullPercent: [1, 0.4, 0], hue: 2 }],
]);

const COLOR_PROFILES = new Map<string, ColorSpace>([
  ["srgb", "srgb"],
  ["srgb-linear", "srgb-linear"],
  ["display-p3", "display-p3"],
  ["a98-rgb", "a98-rgb"],
  ["prophoto-rgb", "prophoto-rgb"],
  ["rec2020", "rec2020"],
  ["xyz", "xyz-d65"],
  ["xyz-d65", "xyz-d65"],
  ["xyz-d50", "xyz-d50"],
]);

const NAMED = new Map([
  ["black", "#000000"],
  ["white", "#ffffff"],
  ["transparent", "#00000000"],
]);

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iu;
const HUE_UNITS = new Map([
  ["", 1],
  ["deg", 1],
  ["grad", 0.9],
  ["rad", 180 / Math.PI],
  ["turn", 360],
]);

function hexColor(text: string): ColorValue | undefined {
  const digits = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/iu.exec(text)?.[1];
  if (digits === undefined) return undefined;
  const full =
    digits.length <= 4
      ? digits.replaceAll(/./gu, (digit) => digit + digit)
      : digits;
  const channel = (index: number) =>
    Number.parseInt(full.slice(index * 2, index * 2 + 2), 16) / 255;
  return srgbColor(
    [channel(0), channel(1), channel(2)],
    full.length === 8 ? channel(3) : 1,
  );
}

function srgbColor(
  components: readonly [number, number, number],
  alpha: number,
): ColorValue {
  return withAlpha(
    { colorSpace: "srgb", components, hex: srgbHex(components) },
    alpha,
  );
}

function withAlpha(color: ColorValue, alpha: number): ColorValue {
  return alpha === 1 ? color : { ...color, alpha };
}

function parseNumber(
  token: string,
  fullPercent: number,
  hueUnit: boolean,
): ColorComponent | undefined {
  if (token.toLowerCase() === "none") return "none";
  const number = NUMBER.exec(token)?.[0];
  if (number === undefined) return undefined;
  const unit = token.slice(number.length).toLowerCase();
  const value = Number(number);
  if (!Number.isFinite(value) || (hueUnit && unit === "%")) return undefined;
  if (unit === "%") return (value / 100) * fullPercent;
  const hueScale = hueUnit ? HUE_UNITS.get(unit) : undefined;
  if (hueScale !== undefined) {
    const degrees = value * hueScale;
    if (!Number.isFinite(degrees)) return undefined;
    return degrees >= 0 && degrees < 360
      ? degrees
      : ((degrees % 360) + 360) % 360;
  }
  return unit === "" ? value : undefined;
}

function parseAlpha(token: string | undefined): number | undefined {
  if (token === undefined) return 1;
  const alpha = parseNumber(token, 1, false);
  if (alpha === undefined) return undefined;
  return alpha === "none" ? 0 : Math.min(1, Math.max(0, alpha));
}

interface ColorArguments {
  readonly components: readonly string[];
  readonly alpha: string | undefined;
}

function modernArguments(body: string): ColorArguments | undefined {
  const [main = "", alpha, ...rest] = body
    .split("/")
    .map((part) => part.trim());
  return rest.length > 0
    ? undefined
    : {
        components: main.split(/\s+/u).filter((part) => part !== ""),
        alpha,
      };
}

/** The arguments of the comma syntax, which only `rgb()` and `hsl()` have: no `none`, and percentages for every channel or none of `rgb()`, and for the last two of `hsl()`. */
function legacyArguments(
  space: ColorSpace,
  body: string,
): ColorArguments | undefined {
  if (/none/iu.test(body)) return undefined;
  const parts = body.split(",").map((part) => part.trim());
  const [first, second, third] = parts.map((part) => part.endsWith("%"));
  const written =
    space === "srgb"
      ? first === second && second === third
      : space === "hsl" && second === true && third === true;
  return written && parts.length <= 4
    ? { components: parts.slice(0, 3), alpha: parts[3] }
    : undefined;
}

function readComponents(
  parts: readonly string[],
  fullPercent: ValueAtFullPercent,
  hue: number | undefined,
): Components | undefined {
  if (parts.length !== 3) return undefined;
  const components = parts.map((part, index) =>
    parseNumber(part, fullPercent[index] ?? 1, index === hue),
  );
  const [first, second, third] = components;
  if (first === undefined || second === undefined || third === undefined)
    return undefined;
  return [first, second, third];
}

function functionColor(name: string, body: string): ColorValue | undefined {
  if (name === "color") {
    const written = modernArguments(body);
    const [profile = "", ...rest] = written?.components ?? [];
    const space = COLOR_PROFILES.get(profile.toLowerCase());
    if (space === undefined) return undefined;
    const components = readComponents(rest, [1, 1, 1], undefined);
    const alpha = parseAlpha(written?.alpha);
    return components === undefined || alpha === undefined
      ? undefined
      : checked({ colorSpace: space, components }, alpha);
  }
  const syntax = FUNCTIONS.get(name);
  if (syntax === undefined) return undefined;
  const written = body.includes(",")
    ? legacyArguments(syntax.space, body)
    : modernArguments(body);
  if (written === undefined) return undefined;
  const parts = written.components;
  const components = readComponents(parts, syntax.fullPercent, syntax.hue);
  const alpha = parseAlpha(written.alpha);
  if (components === undefined || alpha === undefined) return undefined;
  if (syntax.space === "srgb") {
    const percentages = parts.map((part) => part.endsWith("%"));
    const channels = components.map((component, index) =>
      component === "none"
        ? 0
        : percentages[index] === true
          ? component
          : component / 255,
    );
    const [red = 0, green = 0, blue = 0] = channels.map((channel) =>
      Math.min(1, Math.max(0, channel)),
    );
    return srgbColor([red, green, blue], alpha);
  }
  return checked({ colorSpace: syntax.space, components }, alpha);
}

function checked(color: ColorValue, alpha: number): ColorValue | undefined {
  return componentRangeError(color) === undefined
    ? withAlpha(color, alpha)
    : undefined;
}

/**
 * Reads a CSS color as a DTCG color: a hex, `black`, `white`, `transparent`,
 * or a color function (`rgb`, `hsl`, `hwb`, `lab`, `lch`, `oklab`, `oklch`,
 * `color()`), in the modern or the legacy comma syntax. Returns undefined for
 * anything else, such as `currentColor`, `var()` or a relative color.
 */
export function parseCssColor(text: string): ColorValue | undefined {
  const value = text.trim();
  const lower = value.toLowerCase();
  const named = NAMED.get(lower);
  if (named !== undefined) return hexColor(named);
  if (value.startsWith("#")) return hexColor(value);
  const call = /^([a-z-]+)\(([^()]*)\)$/iu.exec(value);
  if (call === null) return undefined;
  const [, name = "", body = ""] = call;
  if (/\bfrom\b|var\(/iu.test(body)) return undefined;
  return functionColor(name.toLowerCase(), body);
}
