import type { AxisCondition, DesignInput } from "./axes";
import type { ColorValue } from "./color";
import { cssValue, variableName } from "./css-values";
import type { DesignIssue } from "./design-error";
import type { StylesheetPackage } from "./dms-extension";
import { throwIssues } from "./issues";
import { compareNames } from "./natural-order";
import type { DesignSource } from "./read-design";
import type { AliasValue, LiteralValue, SourceToken } from "./token-documents";
import {
  ALIAS,
  type CubicBezierValue,
  type DimensionValue,
  type DurationValue,
  GRADIENT_POSITION_BOUND,
  type GradientStop,
  NEGATIVE_BLUR,
  NEGATIVE_BORDER_WIDTH,
  type RawGradientStop,
  type RawShadowLayer,
  type RawValues,
  type ShadowLayer,
  STROKE_STYLES,
  type StrokeStyle,
  type TokenType,
  type TypedValue,
} from "./token-values";

/** A token resolved for one input: its type, its value with every alias replaced, and its CSS. */
export type ResolvedToken = TypedValue & {
  readonly path: string;
  /** The CSS custom property it compiles to, such as `--ui-bg`. */
  readonly variable: string;
  /** The value as CSS text, the same bytes for the same value. */
  readonly css: string;
  /**
   * The package whose stylesheet already declares the variable, as the
   * declaration that applies says: the compiled CSS leaves the token out.
   */
  readonly declaredBy: StylesheetPackage | undefined;
};

const ALIAS_DEPTH = 64;

const ALIAS_DEPTH_MESSAGE = `is more than ${ALIAS_DEPTH} aliases deep: a chain of aliases holds at most ${ALIAS_DEPTH}`;

const SHADOW_LAYERS = 64;

type RawPart =
  | ColorValue
  | DimensionValue
  | DurationValue
  | CubicBezierValue
  | RawShadowLayer;

function isReference(value: string | number | RawPart): value is string {
  return typeof value === "string";
}

function isLayerList(
  value: RawValues["shadow"],
): value is (string | RawShadowLayer)[] {
  return Array.isArray(value);
}

function appliesTo(
  when: AxisCondition | undefined,
  input: DesignInput,
): boolean {
  return when === undefined || input[when.axis] === when.context;
}

class AliasResolver {
  readonly #done = new Map<string, TypedValue | undefined>();
  readonly #aliases = new Map<string, number>();
  readonly #stack: { readonly path: string; aliases: number }[] = [];

  constructor(
    private readonly declared: ReadonlyMap<string, SourceToken>,
    private readonly issues: DesignIssue[],
  ) {}

  token(path: string): TypedValue | undefined {
    if (this.#done.has(path)) return this.#done.get(path);
    const source = this.declared.get(path);
    if (source === undefined) return undefined;
    const start = this.#stack.findIndex((frame) => frame.path === path);
    if (start !== -1) {
      const cycle = this.#stack.slice(start).map((frame) => frame.path);
      this.report(
        source,
        `is part of an alias cycle: ${[...cycle, path].join(" -> ")}`,
      );
      return undefined;
    }
    if (this.#stack.length > ALIAS_DEPTH) {
      this.report(source, ALIAS_DEPTH_MESSAGE);
      return undefined;
    }
    const frame = { path, aliases: 0 };
    this.#stack.push(frame);
    const resolved =
      source.value.kind === "alias"
        ? this.alias(source, source.value)
        : this.literal(source, source.value);
    this.#stack.pop();
    const value = frame.aliases > ALIAS_DEPTH ? undefined : resolved;
    if (resolved !== undefined && value === undefined) {
      this.report(source, ALIAS_DEPTH_MESSAGE);
    }
    this.#aliases.set(path, frame.aliases);
    this.#done.set(path, value);
    return value;
  }

  private report(source: SourceToken, message: string): void {
    this.issues.push({ file: source.file, path: source.path, message });
  }

  private target(
    source: SourceToken,
    path: string,
    expected: TokenType | undefined,
  ): TypedValue | undefined {
    if (!this.declared.has(path)) {
      this.report(source, `{${path}} names no token`);
      return undefined;
    }
    const target = this.token(path);
    const frame = this.#stack.at(-1);
    if (frame !== undefined) {
      frame.aliases = Math.max(
        frame.aliases,
        (this.#aliases.get(path) ?? 0) + 1,
      );
    }
    if (
      target !== undefined &&
      expected !== undefined &&
      target.type !== expected
    ) {
      this.report(
        source,
        `{${path}} is a ${target.type} token where a ${expected} is expected`,
      );
      return undefined;
    }
    return target;
  }

  private reference(
    source: SourceToken,
    alias: string,
    expected: TokenType,
  ): TypedValue | undefined {
    return this.target(source, ALIAS.exec(alias)?.[1] ?? alias, expected);
  }

  private alias(
    source: SourceToken,
    value: AliasValue,
  ): TypedValue | undefined {
    return this.target(source, value.target, value.type);
  }

  private color(
    source: SourceToken,
    raw: string | ColorValue,
  ): ColorValue | undefined {
    if (!isReference(raw)) return raw;
    const target = this.reference(source, raw, "color");
    return target?.type === "color" ? target.value : undefined;
  }

  private dimension(
    source: SourceToken,
    raw: string | DimensionValue,
  ): DimensionValue | undefined {
    if (!isReference(raw)) return raw;
    const target = this.reference(source, raw, "dimension");
    return target?.type === "dimension" ? target.value : undefined;
  }

  private duration(
    source: SourceToken,
    raw: string | DurationValue,
  ): DurationValue | undefined {
    if (!isReference(raw)) return raw;
    const target = this.reference(source, raw, "duration");
    return target?.type === "duration" ? target.value : undefined;
  }

  private cubicBezier(
    source: SourceToken,
    raw: string | CubicBezierValue,
  ): CubicBezierValue | undefined {
    if (!isReference(raw)) return raw;
    const target = this.reference(source, raw, "cubicBezier");
    return target?.type === "cubicBezier" ? target.value : undefined;
  }

  private position(
    source: SourceToken,
    raw: string | number,
  ): number | undefined {
    if (!isReference(raw)) return raw;
    const target = this.reference(source, raw, "number");
    return target?.type === "number" ? target.value : undefined;
  }

  private strokeStyle(
    source: SourceToken,
    raw: string,
  ): StrokeStyle | undefined {
    if (!ALIAS.test(raw)) return STROKE_STYLES.find((style) => style === raw);
    const target = this.reference(source, raw, "strokeStyle");
    return target?.type === "strokeStyle" ? target.value : undefined;
  }

  private shadowLayer(
    source: SourceToken,
    raw: RawShadowLayer,
  ): ShadowLayer | undefined {
    const color = this.color(source, raw.color);
    const offsetX = this.dimension(source, raw.offsetX);
    const offsetY = this.dimension(source, raw.offsetY);
    const blur = this.dimension(source, raw.blur);
    const spread = this.dimension(source, raw.spread);
    if (color === undefined || offsetX === undefined || offsetY === undefined)
      return undefined;
    if (blur === undefined || spread === undefined) return undefined;
    if (blur.value < 0) {
      this.report(source, NEGATIVE_BLUR);
      return undefined;
    }
    return { color, offsetX, offsetY, blur, spread, inset: raw.inset ?? false };
  }

  private shadow(
    source: SourceToken,
    raw: RawValues["shadow"],
  ): TypedValue | undefined {
    const layers: ShadowLayer[] = [];
    for (const entry of isLayerList(raw) ? raw : [raw]) {
      if (isReference(entry)) {
        const target = this.reference(source, entry, "shadow");
        if (target?.type !== "shadow") return undefined;
        layers.push(...target.value);
      } else {
        const layer = this.shadowLayer(source, entry);
        if (layer === undefined) return undefined;
        layers.push(layer);
      }
      if (layers.length > SHADOW_LAYERS) {
        this.report(
          source,
          `has more than ${SHADOW_LAYERS} layers, those of the shadows it references included: a shadow holds at most ${SHADOW_LAYERS}`,
        );
        return undefined;
      }
    }
    return { type: "shadow", value: layers };
  }

  private border(
    source: SourceToken,
    raw: RawValues["border"],
  ): TypedValue | undefined {
    const color = this.color(source, raw.color);
    const width = this.dimension(source, raw.width);
    const style = this.strokeStyle(source, raw.style);
    if (color === undefined || width === undefined || style === undefined)
      return undefined;
    if (width.value < 0) {
      this.report(source, NEGATIVE_BORDER_WIDTH);
      return undefined;
    }
    return { type: "border", value: { color, width, style } };
  }

  private gradientStop(
    source: SourceToken,
    raw: RawGradientStop,
  ): GradientStop | undefined {
    const color = this.color(source, raw.color);
    const position = this.position(source, raw.position);
    if (color === undefined || position === undefined) return undefined;
    return { color, position };
  }

  private gradient(
    source: SourceToken,
    raw: RawValues["gradient"],
  ): TypedValue | undefined {
    const stops = raw.map((stop) => this.gradientStop(source, stop));
    const resolved = stops.filter((stop) => stop !== undefined);
    if (resolved.length < stops.length) return undefined;
    let ordered = true;
    resolved.forEach(({ position }, index) => {
      if (position < 0 || position > 1) {
        this.report(
          source,
          `stop ${index + 1} is at ${position}: ${GRADIENT_POSITION_BOUND}`,
        );
        ordered = false;
      }
      const before = resolved[index - 1]?.position;
      if (before !== undefined && position < before) {
        this.report(
          source,
          `stop ${index + 1} is at ${position}, before the ${before} of the stop above it: a gradient's positions never decrease`,
        );
        ordered = false;
      }
    });
    return ordered ? { type: "gradient", value: resolved } : undefined;
  }

  private transition(
    source: SourceToken,
    raw: RawValues["transition"],
  ): TypedValue | undefined {
    const duration = this.duration(source, raw.duration);
    const delay = this.duration(source, raw.delay);
    const timingFunction = this.cubicBezier(source, raw.timingFunction);
    if (
      duration === undefined ||
      delay === undefined ||
      timingFunction === undefined
    )
      return undefined;
    return { type: "transition", value: { duration, delay, timingFunction } };
  }

  private literal(
    source: SourceToken,
    value: LiteralValue,
  ): TypedValue | undefined {
    switch (value.type) {
      case "color":
        return { type: value.type, value: value.literal };
      case "dimension":
        return { type: value.type, value: value.literal };
      case "fontFamily":
        return { type: value.type, value: value.literal };
      case "fontWeight":
        return { type: value.type, value: value.literal };
      case "duration":
        return { type: value.type, value: value.literal };
      case "cubicBezier":
        return { type: value.type, value: value.literal };
      case "number":
        return { type: value.type, value: value.literal };
      case "strokeStyle":
        return { type: value.type, value: value.literal };
      case "shadow":
        return this.shadow(source, value.literal);
      case "border":
        return this.border(source, value.literal);
      case "transition":
        return this.transition(source, value.literal);
      case "gradient":
        return this.gradient(source, value.literal);
    }
  }
}

function reportGroupConflicts(
  declared: ReadonlyMap<string, SourceToken>,
  issues: DesignIssue[],
): void {
  for (const [path, token] of declared) {
    const names = path.split(".");
    for (let end = 1; end < names.length; end++) {
      const group = names.slice(0, end).join(".");
      const holder = declared.get(group);
      if (holder !== undefined) {
        issues.push({
          file: token.file,
          path,
          message: `${group} is a token in ${holder.file}, so it cannot also be a group`,
        });
      }
    }
  }
}

export function resolveTokens(
  sources: readonly DesignSource[],
  input: DesignInput,
  issues: DesignIssue[],
): Map<string, ResolvedToken> {
  const declared = new Map<string, SourceToken>();
  for (const source of sources) {
    for (const layer of source.layers) {
      if (!appliesTo(layer.when, input)) continue;
      for (const token of layer.tokens) declared.set(token.path, token);
    }
  }
  reportGroupConflicts(declared, issues);
  const resolver = new AliasResolver(declared, issues);
  const resolved = new Map<string, ResolvedToken>();
  for (const [path, token] of [...declared].sort(([left], [right]) =>
    compareNames(left, right),
  )) {
    const typed = resolver.token(path);
    if (typed !== undefined) {
      resolved.set(path, {
        ...typed,
        path,
        variable: variableName(path),
        css: cssValue(typed),
        declaredBy: token.declaredBy,
      });
    }
  }
  return resolved;
}

/**
 * Resolves the tokens of `sources` under `input`, as the DTCG resolver does:
 * each source applies its sets and the contexts `input` selects, in its
 * resolution order, the later sources over the earlier ones, a later token
 * replacing an earlier one of the same path whole; then every alias is
 * replaced by the value it names. Throws a {@link DesignError} listing every
 * alias that names no token, has the wrong type, loops or ends a chain of
 * more than 64 aliases, and every shadow of more than 64 layers.
 */
export function resolveDesign(
  sources: readonly DesignSource[],
  input: DesignInput,
): ReadonlyMap<string, ResolvedToken> {
  const issues: DesignIssue[] = [];
  const resolved = resolveTokens(sources, input, issues);
  throwIssues(issues);
  return resolved;
}
