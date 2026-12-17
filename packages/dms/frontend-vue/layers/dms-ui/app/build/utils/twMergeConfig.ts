import type { TWMergeConfig } from "tailwind-variants";

/**
 * The shadows the DMS default adds to Tailwind's own scale, as the suffix of
 * their class: `halo-sm` for `shadow-halo-sm`.
 */
const DMS_SHADOWS = [
  "halo-sm",
  "halo",
  "halo-lg",
  "halo-xl",
  "glow",
  "edge",
  "edge-end",
] as const;

/** The border widths of a design system, as the suffix of their class: `thin` for `border-thin`. */
const DMS_BORDER_WIDTHS = ["thin", "thick"] as const;

/** The sides of a border that have a width class: `x` for `border-x-thin`, `bs` for `border-bs-thin`. */
const BORDER_SIDES = [
  "x",
  "y",
  "s",
  "e",
  "bs",
  "be",
  "t",
  "r",
  "b",
  "l",
] as const;

/** The axes of a divider that have a width class: `x` for `divide-x-thin`. */
const DIVIDE_AXES = ["x", "y"] as const;

/** A class group with the widths of a design system as the values of `prefix`. */
function widthGroup(
  group: string,
  prefix: string,
): [string, Record<string, string[]>[]] {
  return [group, [{ [prefix]: [...DMS_BORDER_WIDTHS] }]];
}

/**
 * The class group of each border side and divider axis, with the widths of a
 * design system added to its own. The names are built from the side, so they
 * read as the keys of a merge config and not as the classes they stand for.
 */
const SIDE_WIDTH_GROUPS = Object.fromEntries([
  ...BORDER_SIDES.map((side) =>
    widthGroup(`border-w-${side}`, `border-${side}`),
  ),
  ...DIVIDE_AXES.map((axis) => widthGroup(`divide-${axis}`, `divide-${axis}`)),
]);

/** The font families of a design system besides `sans`, `mono` and `heading`, as the suffix of their class: `data` for `font-data`. */
const DMS_FONTS = ["data", "label"] as const;

/**
 * The tailwind-merge config of every `tv()` and of Nuxt UI's own. It names the
 * classes the DMS default adds to Tailwind's, so a merge files each in its
 * group: `border-thin` is a border width, which replaces another width and
 * keeps `border-default`, a color; `rounded-pill` replaces `rounded-md`;
 * `shadow-halo` replaces `shadow-sm`; `font-label` replaces `font-mono`.
 *
 * It holds data only, so the app config, which the e-mail bundle imports,
 * reads it without bundling tailwind-merge.
 */
export const DMS_TW_MERGE_CONFIG = {
  extend: {
    theme: { radius: ["pill"] },
    classGroups: {
      shadow: [{ shadow: [...DMS_SHADOWS] }],
      "border-w": [{ border: [...DMS_BORDER_WIDTHS] }],
      ...SIDE_WIDTH_GROUPS,
      "font-family": [{ font: [...DMS_FONTS] }],
    },
  },
} satisfies TWMergeConfig;
