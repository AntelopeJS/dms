import { createTV, type TWMergeConfig } from "tailwind-variants";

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

/** The font families of a design system besides `sans`, `mono` and `heading`, as the suffix of their class: `data` for `font-data`. */
const DMS_FONTS = ["data", "label"] as const;

/**
 * The tailwind-merge config of every `tv()` and of Nuxt UI's own. It names the
 * classes the DMS default adds to Tailwind's, so a merge files each in its
 * group: `border-thin` is a border width, which replaces another width and
 * keeps `border-default`, a color; `rounded-pill` replaces `rounded-md`;
 * `shadow-halo` replaces `shadow-sm`; `font-label` replaces `font-mono`.
 */
export const DMS_TW_MERGE_CONFIG = {
  extend: {
    theme: { radius: ["pill"] },
    classGroups: {
      shadow: [{ shadow: [...DMS_SHADOWS] }],
      "border-w": [{ border: [...DMS_BORDER_WIDTHS] }],
      "border-w-x": [{ "border-x": [...DMS_BORDER_WIDTHS] }],
      "border-w-y": [{ "border-y": [...DMS_BORDER_WIDTHS] }],
      "border-w-s": [{ "border-s": [...DMS_BORDER_WIDTHS] }],
      "border-w-e": [{ "border-e": [...DMS_BORDER_WIDTHS] }],
      "border-w-bs": [{ "border-bs": [...DMS_BORDER_WIDTHS] }],
      "border-w-be": [{ "border-be": [...DMS_BORDER_WIDTHS] }],
      "border-w-t": [{ "border-t": [...DMS_BORDER_WIDTHS] }],
      "border-w-r": [{ "border-r": [...DMS_BORDER_WIDTHS] }],
      "border-w-b": [{ "border-b": [...DMS_BORDER_WIDTHS] }],
      "border-w-l": [{ "border-l": [...DMS_BORDER_WIDTHS] }],
      "divide-x": [{ "divide-x": [...DMS_BORDER_WIDTHS] }],
      "divide-y": [{ "divide-y": [...DMS_BORDER_WIDTHS] }],
      "font-family": [{ font: [...DMS_FONTS] }],
    },
  },
} satisfies TWMergeConfig;

/**
 * `tv()` of the DMS: tailwind-variants with {@link DMS_TW_MERGE_CONFIG}, so
 * the classes of a design system merge as the DMS draws them. Import it in
 * place of `tv` from `tailwind-variants`, whose default config files
 * `border-thin` as a border color and keeps `rounded-md` beside
 * `rounded-pill`.
 */
export const tv = createTV({ twMergeConfig: DMS_TW_MERGE_CONFIG });
