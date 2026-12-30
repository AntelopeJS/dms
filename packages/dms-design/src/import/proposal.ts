import type { Role } from "../axes";
import { DesignError } from "../design-error";
import type { PaletteStep } from "../palette";
import type { TokenType, TypedValue } from "../token-values";

/** The formats an import reads. */
export type ImportFormat = "tailwind" | "figma" | "tokens-studio";

/** A naming of a known design system whose names map onto the DMS variables. */
export type Vocabulary = "shadcn" | "material" | "ios";

/**
 * Where an imported value applies: under every input (`base`), or under one
 * theme at normal or at increased contrast.
 */
export const IMPORT_CONTEXTS = [
  "base",
  "light",
  "dark",
  "light-increased",
  "dark-increased",
] as const;

/** One of {@link IMPORT_CONTEXTS}. */
export type ImportContext = (typeof IMPORT_CONTEXTS)[number];

/** A value of a row in one context: a literal with its CSS text, or the value of another row. */
export type ImportValue =
  | {
      readonly kind: "literal";
      readonly value: TypedValue;
      readonly css: string;
    }
  | { readonly kind: "alias"; readonly row: string };

/** Where a row goes: a step of a palette (tier 1), or a variable the DMS reads, which the token pins. */
export type ImportTarget =
  | {
      readonly kind: "palette";
      readonly palette: string;
      readonly step: PaletteStep;
    }
  | { readonly kind: "token"; readonly path: string };

export const MAX_DEPTH = 64;

const MAX_SOURCE_LENGTH = 16_000_000;

export function refuseLongSource(texts: readonly string[]): void {
  const length = texts.reduce((sum, text) => sum + text.length, 0);
  if (length > MAX_SOURCE_LENGTH)
    throw new DesignError([
      {
        message: `holds ${length.toLocaleString("en-US")} characters, more than the ${MAX_SOURCE_LENGTH.toLocaleString("en-US")} an import reads`,
      },
    ]);
}

export function targetPath(target: ImportTarget): string {
  return target.kind === "palette"
    ? `color.${target.palette}.${target.step}`
    : target.path;
}

export const CONTEXT_FALLBACKS: Readonly<
  Record<ImportContext, readonly ImportContext[]>
> = {
  base: ["base"],
  light: ["light", "base"],
  dark: ["dark", "base"],
  "light-increased": ["light-increased", "light", "base"],
  "dark-increased": ["dark-increased", "dark", "base"],
};

export const SEED_CONTEXTS: readonly ImportContext[] = [
  "light",
  "dark",
  "light-increased",
  "dark-increased",
];

export function literalIn(
  rows: ReadonlyMap<string, ImportRow>,
  id: string,
  context: ImportContext,
  hops = 0,
): TypedValue | undefined {
  const row = rows.get(id);
  if (row === undefined || hops > MAX_DEPTH) return undefined;
  for (const fallback of CONTEXT_FALLBACKS[context]) {
    const value = row.values[fallback];
    if (value === undefined) continue;
    return value.kind === "literal"
      ? value.value
      : literalIn(rows, value.row, context, hops + 1);
  }
  return undefined;
}

export function reaches(
  values: Readonly<Partial<Record<ImportContext, ImportValue>>>,
  context: ImportContext,
): boolean {
  if (CONTEXT_FALLBACKS[context].some((each) => values[each] !== undefined))
    return true;
  return (
    context === "base" && reaches(values, "light") && reaches(values, "dark")
  );
}

/**
 * The palette a role follows (tier 2): a palette of the import or of the DMS,
 * or a palette generated from the color of a row, which also pins the
 * role's variable to that color: the one the row gives in light, or in dark
 * when it gives none in light.
 */
export type RoleSource =
  | {
      readonly kind: "palette";
      readonly palette: string;
      readonly confidence: number;
    }
  | {
      readonly kind: "color";
      readonly row: string;
      readonly confidence: number;
    };

/** One named value of the source, with its value in each context it has. */
export interface ImportRow {
  /** The source's own name for it, unique in the proposal: `--primary`, `Schemes/Primary`. */
  readonly id: string;
  readonly type: TokenType;
  readonly values: Readonly<Partial<Record<ImportContext, ImportValue>>>;
  /** The proposed place, undefined when no DMS variable matches the name: the row is then left out unless a role reads it. */
  readonly target: ImportTarget | undefined;
  /** 1 for a name a known table or the format itself gives, lower for a guess, 0 without a target. */
  readonly confidence: number;
  /** What the import changed to read the value, such as a color string turned into a color object. */
  readonly notes: readonly string[];
}

/** Why a value cannot become a token. */
export const LEFTOVER_KINDS = [
  "not-a-token",
  "binding",
  "formula",
  "unit",
  "type",
  "invalid",
  "reference",
  "no-context",
  "alternative-theme",
] as const;

/** One of {@link LEFTOVER_KINDS}. */
export type LeftoverKind = (typeof LEFTOVER_KINDS)[number];

/** A value of the source that the import does not place, with the reason. */
export interface ImportLeftover {
  readonly source: string;
  /** The source's mode, when the source has modes. */
  readonly mode: string | undefined;
  readonly kind: LeftoverKind;
  readonly reason: string;
}

/**
 * What an import proposes, for the person to check before it is written: each
 * value of the source with the place proposed for it and how sure the import
 * is, the palette each role follows, and every value left out with its reason.
 * It is plain JSON. Change targets and roles, then {@link applyImport} writes
 * the design system.
 */
export interface ImportProposal {
  readonly format: ImportFormat;
  /** The known naming the source follows, when the import recognized one. */
  readonly vocabulary: Vocabulary | undefined;
  readonly rows: readonly ImportRow[];
  readonly roles: Readonly<Partial<Record<Role, RoleSource>>>;
  readonly leftovers: readonly ImportLeftover[];
}
