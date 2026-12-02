import type { Role } from "../axes";
import { PALETTE_STEPS, type PaletteStep } from "../palette";
import type { TokenType } from "../token-values";
import type { Placement } from "./collect";
import type { ImportTarget, RoleSource, Vocabulary } from "./proposal";

/** What a known name of a vocabulary becomes: a DMS variable, or the color of a role. */
type Meaning =
  | { readonly target: ImportTarget }
  | { readonly role: Role }
  | { readonly ignore: string };

const token = (path: string): Meaning => ({ target: { kind: "token", path } });

const VOCABULARIES: Readonly<Record<Vocabulary, ReadonlyMap<string, Meaning>>> =
  {
    shadcn: new Map([
      ["background", token("ui.bg")],
      ["foreground", token("ui.text")],
      ["card", token("ui.bg-elevated")],
      ["muted", token("ui.bg-muted")],
      ["muted-foreground", token("ui.text-muted")],
      ["accent", token("ui.bg-accented")],
      ["border", token("ui.border")],
      ["input", token("ui.border-accented")],
      ["primary", { role: "primary" }],
      ["destructive", { role: "error" }],
      [
        "secondary",
        {
          ignore:
            "shadcn's secondary is the background of secondary buttons, not an accent",
        },
      ],
    ]),
    material: new Map([
      ["schemes/primary", { role: "primary" }],
      ["schemes/secondary", { role: "secondary" }],
      ["schemes/error", { role: "error" }],
      ["schemes/surface", token("ui.bg")],
      ["schemes/on-surface", token("ui.text")],
      ["schemes/on-surface-variant", token("ui.text-muted")],
      ["schemes/outline", token("ui.border-accented")],
      ["schemes/outline-variant", token("ui.border")],
      ["schemes/surface-container", token("ui.bg-muted")],
      ["schemes/surface-container-high", token("ui.bg-elevated")],
      ["schemes/surface-container-highest", token("ui.bg-accented")],
      ["schemes/inverse-surface", token("ui.bg-inverted")],
      ["corner/extra-small", token("radius.xs")],
      ["corner/small", token("radius.sm")],
      ["corner/medium", token("radius.md")],
      ["corner/large", token("radius.lg")],
      ["corner/extra-large", token("radius.xl")],
    ]),
    ios: new Map([
      ["labels/primary", token("ui.text")],
      ["labels/secondary", token("ui.text-muted")],
      ["labels/tertiary", token("ui.text-dimmed")],
      ["backgrounds/primary", token("ui.bg")],
      ["backgrounds/secondary", token("ui.bg-muted")],
      ["backgrounds/tertiary", token("ui.bg-elevated")],
      ["separators/opaque", token("ui.border")],
      ["accents/red", { role: "error" }],
      ["accents/green", { role: "success" }],
      ["accents/orange", { role: "warning" }],
      ["accents/blue", { role: "info" }],
    ]),
  };

/** The shadcn `--radius` is its `lg` radius; the Nuxt UI `--ui-radius` is the base unit, half of it. */
export const SHADCN_RADIUS = "radius";

const SIGNATURES: Readonly<Record<Vocabulary, readonly string[]>> = {
  shadcn: ["primary-foreground", "muted-foreground", "popover", "destructive"],
  material: [
    "schemes/on-surface",
    "schemes/surface-container",
    "schemes/outline-variant",
  ],
  ios: ["labels/primary", "backgrounds/primary", "separators/opaque"],
};

/** A source name in the form the tables use: lowercase, words joined by `-`, groups by `/`. */
export function normalName(name: string): string {
  return name
    .replace(/^--/u, "")
    .split(/[/.]/u)
    .map((part) =>
      part
        .replaceAll(/([a-z\d])([A-Z])/gu, "$1-$2")
        .toLowerCase()
        .replaceAll(/[^\da-z]+/gu, "-")
        .replaceAll(/^-|-$/gu, ""),
    )
    .join("/");
}

const VOCABULARY_NAMES: readonly Vocabulary[] = ["shadcn", "material", "ios"];

/** The vocabulary whose signature names the source uses, if any. */
export function recognize(names: Iterable<string>): Vocabulary | undefined {
  const known = new Set([...new Set(names)].map(normalName));
  return VOCABULARY_NAMES.find((vocabulary) =>
    SIGNATURES[vocabulary].every((name) => known.has(name)),
  );
}

function vocabularyMeaning(
  vocabulary: Vocabulary | undefined,
  name: string,
): Meaning | undefined {
  return vocabulary === undefined
    ? undefined
    : VOCABULARIES[vocabulary].get(normalName(name));
}

const FAMILIES = {
  text: [
    "text",
    "texts",
    "fg",
    "foreground",
    "label",
    "labels",
    "content",
    "ink",
    "copy",
  ],
  bg: [
    "background",
    "backgrounds",
    "bg",
    "surface",
    "surfaces",
    "canvas",
    "page",
  ],
  border: [
    "border",
    "borders",
    "outline",
    "outlines",
    "stroke",
    "strokes",
    "separator",
    "separators",
    "divider",
    "dividers",
    "line",
    "lines",
  ],
} as const;

type Family = keyof typeof FAMILIES;

const FAMILY_NAMES: readonly Family[] = ["text", "bg", "border"];

const LEVELS: readonly (readonly [string, readonly string[]])[] = [
  ["", ["primary", "default", "base", "main", "normal", "regular"]],
  ["-muted", ["secondary", "muted", "soft", "weak"]],
  [
    "-dimmed",
    [
      "tertiary",
      "dimmed",
      "dim",
      "disabled",
      "placeholder",
      "faint",
      "quaternary",
    ],
  ],
  [
    "-elevated",
    ["elevated", "raised", "card", "container", "popover", "overlay"],
  ],
  [
    "-accented",
    ["accent", "accented", "strong", "emphasis", "hover", "active", "selected"],
  ],
  ["-inverted", ["inverse", "inverted", "invert"]],
  ["-highlighted", ["highlight", "highlighted", "heading", "title"]],
];

const VARIABLES: Readonly<Record<Family, readonly string[]>> = {
  text: ["", "-muted", "-dimmed", "-inverted", "-highlighted"],
  bg: ["", "-muted", "-elevated", "-accented", "-inverted"],
  border: ["", "-muted", "-accented", "-inverted"],
};

const ROLE_WORDS: readonly (readonly [Role, readonly string[]])[] = [
  ["primary", ["brand", "primary", "accent"]],
  ["secondary", ["secondary"]],
  ["error", ["error", "danger", "destructive", "negative", "critical"]],
  ["success", ["success", "positive", "valid"]],
  ["warning", ["warning", "caution", "attention"]],
  ["info", ["info", "informative", "information", "notice"]],
];

const RADIUS_SIZES = new Map([
  ["none", "none"],
  ["xs", "xs"],
  ["extra-small", "xs"],
  ["sm", "sm"],
  ["small", "sm"],
  ["md", "md"],
  ["medium", "md"],
  ["lg", "lg"],
  ["large", "lg"],
  ["xl", "xl"],
  ["extra-large", "xl"],
  ["2xl", "2xl"],
  ["3xl", "3xl"],
]);

function words(name: string): string[] {
  return normalName(name)
    .split(/[/-]/u)
    .filter((word) => word !== "");
}

function isOnColor(found: readonly string[]): boolean {
  return found.includes("on") || found.some((word) => /^on[a-z]/u.test(word));
}

/** A guess for a color named outside any known vocabulary: a DMS variable by its family and level, or a role. */
function guessColor(
  name: string,
): Placement | { readonly role: Role; readonly confidence: number } {
  const found = words(name);
  if (isOnColor(found)) return { target: undefined, confidence: 0 };
  const families = FAMILY_NAMES.filter((family) =>
    FAMILIES[family].some((word) => found.includes(word)),
  );
  if (families.length === 1 && families[0] !== undefined) {
    const family = families[0];
    const levels = LEVELS.filter(
      ([suffix, levelWords]) =>
        VARIABLES[family].includes(suffix) &&
        levelWords.some((word) => found.includes(word)),
    );
    const level =
      levels.length === 1
        ? levels[0]?.[0]
        : levels.length === 0
          ? ""
          : undefined;
    if (level === undefined) return { target: undefined, confidence: 0 };
    return {
      target: { kind: "token", path: `ui.${family}${level}` },
      confidence: levels.length === 1 ? 0.7 : 0.5,
    };
  }
  if (families.length > 0) return { target: undefined, confidence: 0 };
  const roles = ROLE_WORDS.filter(([, roleWords]) =>
    roleWords.some((word) => found.includes(word)),
  );
  const role = roles.length === 1 ? roles[0]?.[0] : undefined;
  return role === undefined
    ? { target: undefined, confidence: 0 }
    : { role, confidence: 0.6 };
}

const NOWHERE: Placement = { target: undefined, confidence: 0 };

function guessRadius(name: string): Placement {
  const found = words(name);
  if (
    !found.some((word) =>
      ["radius", "rounded", "corner", "corners"].includes(word),
    )
  )
    return NOWHERE;
  const size = found
    .toReversed()
    .map((word) => RADIUS_SIZES.get(word))
    .find((each) => each !== undefined);
  return size === undefined
    ? NOWHERE
    : { target: { kind: "token", path: `radius.${size}` }, confidence: 0.6 };
}

function guessFont(name: string): Placement {
  const found = words(name);
  if (found.some((word) => ["mono", "code", "monospace"].includes(word)))
    return { target: { kind: "token", path: "font.mono" }, confidence: 0.6 };
  if (
    found.some((word) =>
      ["body", "base", "sans", "text", "default", "plain"].includes(word),
    )
  )
    return { target: { kind: "token", path: "font.sans" }, confidence: 0.6 };
  return NOWHERE;
}

/** The palette and step a color named `…/<palette>/<step>` belongs to, Tailwind steps only. */
export function paletteStep(path: readonly string[]): ImportTarget | undefined {
  const step = PALETTE_STEPS.find((each) => each === path.at(-1));
  const groups = path
    .slice(0, -1)
    .filter((part, index) => index > 0 || !/^colou?rs?$/iu.test(part));
  const palette = groups
    .map((part) => normalName(part).replaceAll("/", "-"))
    .join("-");
  return step === undefined || !/^[a-z][\da-z-]*$/u.test(palette)
    ? undefined
    : { kind: "palette", palette, step: step satisfies PaletteStep };
}

const PALETTE_ROLES = new Map<string, readonly [Role, number]>([
  ["primary", ["primary", 0.9]],
  ["brand", ["primary", 0.7]],
  ["secondary", ["secondary", 0.9]],
  ["success", ["success", 0.9]],
  ["info", ["info", 0.9]],
  ["warning", ["warning", 0.9]],
  ["error", ["error", 0.9]],
  ["danger", ["error", 0.8]],
  ["neutral", ["neutral", 0.6]],
]);

function rolesOfPalettes(
  palettes: Iterable<string>,
): Partial<Record<Role, RoleSource>> {
  const roles: Partial<Record<Role, RoleSource>> = {};
  for (const palette of palettes) {
    const claim = PALETTE_ROLES.get(palette);
    if (claim === undefined) continue;
    const [role, confidence] = claim;
    if ((roles[role]?.confidence ?? 0) < confidence)
      roles[role] = { kind: "palette", palette, confidence };
  }
  return roles;
}

/**
 * Places the rows of an import by their names: a known name of the
 * vocabulary first, then the importer's own reading, then a guess when no
 * vocabulary is known. It gathers the roles the names claim, the most
 * certain claim winning, and the palettes, which claim the role they are
 * named after.
 */
export class Placer {
  readonly #claims: Partial<Record<Role, RoleSource>> = {};
  readonly #palettes = new Set<string>();

  constructor(readonly vocabulary: Vocabulary | undefined) {}

  known(id: string, name: string): Placement | undefined {
    const meaning = vocabularyMeaning(this.vocabulary, name);
    if (meaning === undefined) return undefined;
    if ("ignore" in meaning) return { ...NOWHERE, note: meaning.ignore };
    if ("role" in meaning) return this.claim(meaning.role, id, 1);
    return { target: meaning.target, confidence: 1 };
  }

  palette(target: ImportTarget): Placement {
    if (target.kind === "palette") this.#palettes.add(target.palette);
    return { target, confidence: 1 };
  }

  guess(id: string, name: string, type: TokenType): Placement {
    if (this.vocabulary !== undefined) return NOWHERE;
    if (type === "dimension") return guessRadius(name);
    if (type === "fontFamily") return guessFont(name);
    if (type !== "color") return NOWHERE;
    const guess = guessColor(name);
    return "role" in guess
      ? this.claim(guess.role, id, guess.confidence)
      : guess;
  }

  roles(): Partial<Record<Role, RoleSource>> {
    return { ...rolesOfPalettes(this.#palettes), ...this.#claims };
  }

  private claim(role: Role, row: string, confidence: number): Placement {
    if ((this.#claims[role]?.confidence ?? 0) < confidence)
      this.#claims[role] = { kind: "color", row, confidence };
    return NOWHERE;
  }
}
