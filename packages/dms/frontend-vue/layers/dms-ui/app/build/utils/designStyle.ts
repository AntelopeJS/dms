import type { ChoiceKey, ComponentAtomName } from "@antelopejs/dms-design";
import { componentSettings } from "./designComponents";
import { z } from "zod";
import type { DesignDocument, DesignJson, TokenFile } from "./designSystem";
import type { DesignPatch } from "./designSystemEdits";
import { atPath, isObject, tokensAt } from "./designTokenTree";

/** The sidebar's colour scheme: the page's own colours, or the dark one every design system can ask for. */
export const SIDEBAR_SCHEMES = ["page", "dark"] as const;
export type SidebarScheme = (typeof SIDEBAR_SCHEMES)[number];

/**
 * The `dms.sidebar` tokens of the dark scheme, each the neutral step it
 * draws. The active fill and the ink on it are not here: they follow the
 * page's accent fill and its ink.
 */
export const DARK_SIDEBAR_TOKENS = {
  bg: "{color.neutral.900}",
  surface: "{color.neutral.800}",
  field: "{color.neutral.800}",
  "text-highlighted": "{color.neutral.50}",
  text: "{color.neutral.200}",
  "text-toned": "{color.neutral.300}",
  "text-muted": "{color.neutral.400}",
  "text-dimmed": "{color.neutral.400}",
  border: "{color.neutral.800}",
  hover: "{color.neutral.800}",
  active: "{color.neutral.50}",
} as const satisfies Record<string, string>;

/** The token files that hold the sidebar's colours, the dark scheme's in `base` alone. */
const SIDEBAR_FILES = [
  "base",
  "light",
  "dark",
] as const satisfies readonly TokenFile[];

/** The `dms.sidebar` group of one token file of `document`, when it holds one. */
function sidebarGroup(
  document: DesignDocument,
  file: TokenFile,
): Record<string, DesignJson> {
  const dms = document.tokens[file].dms;
  const group = isObject(dms) ? dms.sidebar : undefined;
  return isObject(group) ? group : {};
}

/** The names of the tokens `group` holds, of any depth, as dotted paths. */
function tokenNames(
  group: Readonly<Record<string, DesignJson>>,
  prefix = "",
): string[] {
  return Object.entries(group).flatMap(([name, node]) => {
    if (!isObject(node)) return [];
    return "$value" in node
      ? [`${prefix}${name}`]
      : tokenNames(node, `${prefix}${name}.`);
  });
}

/**
 * The scheme the sidebar's tokens make: `page` when the design holds no
 * `dms.sidebar` token, `dark` when `base` holds exactly
 * {@link DARK_SIDEBAR_TOKENS} and no other file holds one, and none for any
 * other set.
 */
export function sidebarScheme(
  document: DesignDocument | undefined,
): SidebarScheme | undefined {
  if (!document) return undefined;
  const [base, ...others] = SIDEBAR_FILES.map((file) =>
    sidebarGroup(document, file),
  );
  if (others.some((group) => tokenNames(group).length > 0)) return undefined;
  const names = tokenNames(base ?? {});
  if (names.length === 0) return "page";
  const isDark =
    names.length === Object.keys(DARK_SIDEBAR_TOKENS).length &&
    Object.entries(DARK_SIDEBAR_TOKENS).every(([name, value]) => {
      const token = base?.[name];
      return isObject(token) && token.$value === value;
    });
  return isDark ? "dark" : undefined;
}

/**
 * The names of the `base` tokens under `dms.sidebar` that a switch to the
 * dark scheme must remove for `base` to hold exactly its set.
 */
export function leftoverSidebarTokens(
  document: DesignDocument | undefined,
): string[] {
  if (!document) return [];
  return tokenNames(sidebarGroup(document, "base")).filter(
    (name) => !Object.hasOwn(DARK_SIDEBAR_TOKENS, name),
  );
}

/**
 * The merge patches that give the sidebar `scheme`: the dark one writes
 * {@link DARK_SIDEBAR_TOKENS} to `base`, with the tokens under `leftover`
 * removed, and every `dms.sidebar` token of `light` and `dark`; the page's
 * removes every `dms.sidebar` token of the three files.
 */
export function sidebarPatch(
  scheme: SidebarScheme,
  leftover: readonly string[] = [],
): DesignPatch {
  const removed = atPath("dms.sidebar", null);
  if (scheme === "page") {
    return { tokens: { base: removed, light: removed, dark: removed } };
  }
  return {
    tokens: {
      base: tokensAt([
        ...Object.entries(DARK_SIDEBAR_TOKENS).map(
          ([name, value]): [string, DesignJson] => [
            `dms.sidebar.${name}`,
            { $type: "color", $value: value },
          ],
        ),
        ...leftover.map((name): [string, DesignJson] => [
          `dms.sidebar.${name}`,
          null,
        ]),
      ]),
      light: removed,
      dark: removed,
    },
  };
}

/** The widths the Borders control offers, in px; 1 px is the DMS default. */
export const BORDER_WIDTHS = [1, 2, 3] as const;
export type BorderWidth = (typeof BORDER_WIDTHS)[number];

/** The path of the token that sets the width of every border and divider. */
export const BORDER_WIDTH_PATH = "border-width.thin";

const thinBorder = z.object({
  "border-width": z.object({
    thin: z.object({
      $value: z.object({ value: z.number(), unit: z.literal("px") }),
    }),
  }),
});

/**
 * The width in px the design's `border-width.thin` token gives: 1 without
 * one, and undefined for a value that is not in px.
 */
export function borderWidth(
  document: DesignDocument | undefined,
): number | undefined {
  if (!document) return undefined;
  const group = document.tokens.base["border-width"];
  if (!isObject(group) || !tokenNames(group).includes("thin")) return 1;
  const parsed = thinBorder.safeParse(document.tokens.base);
  return parsed.success
    ? parsed.data["border-width"].thin.$value.value
    : undefined;
}

/** A named choice of an atom that the Style section offers. */
interface StyleChoice {
  atom: ComponentAtomName;
  key: ChoiceKey;
}

/** The style of the active menu item, the layout of the sidebar and the fill of the chart's series. */
export const STYLE_CHOICES = {
  active: { atom: "nav", key: "active" },
  layout: { atom: "sidebar", key: "layout" },
  seriesFill: { atom: "chart", key: "seriesFill" },
} as const satisfies Record<string, StyleChoice>;

/** The value of `choice` the design holds for every instance of its atom, or undefined when it holds none, which draws the DMS default. */
export function styleChoiceValue(
  document: DesignDocument | undefined,
  choice: StyleChoice,
): string | undefined {
  return componentSettings(document)[choice.atom]?.["*"]?.[choice.key];
}
