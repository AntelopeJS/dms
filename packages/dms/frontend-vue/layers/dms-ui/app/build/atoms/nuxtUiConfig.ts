import {
  atomClassOf,
  colorMarkers,
  squareMarker,
  variantMarkers,
} from "./markerClass";
import { EYEBROW_CLASS } from "../utils/eyebrow";

/** Semantic fills that are not the accent: bright steps with the ink the design system chose for each (`--ui-on-<role>`), as the accent fill. */
export const SOLID_FILL_COMPOUNDS = [
  {
    color: "secondary",
    variant: "solid",
    class:
      "bg-(--ui-color-secondary-400) text-(--ui-on-secondary) hover:bg-(--ui-color-secondary-300) active:bg-(--ui-color-secondary-300) disabled:bg-(--ui-color-secondary-400) aria-disabled:bg-(--ui-color-secondary-400)",
  },
  {
    color: "success",
    variant: "solid",
    class:
      "bg-(--ui-color-success-500) text-(--ui-on-success) hover:bg-(--ui-color-success-400) active:bg-(--ui-color-success-400) disabled:bg-(--ui-color-success-500) aria-disabled:bg-(--ui-color-success-500)",
  },
  {
    color: "info",
    variant: "solid",
    class:
      "bg-(--ui-color-info-400) text-(--ui-on-info) hover:bg-(--ui-color-info-300) active:bg-(--ui-color-info-300) disabled:bg-(--ui-color-info-400) aria-disabled:bg-(--ui-color-info-400)",
  },
  {
    color: "warning",
    variant: "solid",
    class:
      "bg-(--ui-color-warning-400) text-(--ui-on-warning) hover:bg-(--ui-color-warning-300) active:bg-(--ui-color-warning-300) disabled:bg-(--ui-color-warning-400) aria-disabled:bg-(--ui-color-warning-400)",
  },

  {
    color: "error",
    variant: "solid",
    class:
      "bg-(--ui-color-error-500) text-(--ui-on-error) hover:bg-(--ui-color-error-400) active:bg-(--ui-color-error-400) disabled:bg-(--ui-color-error-500) aria-disabled:bg-(--ui-color-error-500)",
  },
];

/**
 * v2 badges: pill heights 16/18/22/26/28 px, semibold 10-13 px labels. Each
 * size sets `leading-none` after its text size, since tailwind-merge drops a
 * `leading-*` that comes before a later `text-*` size.
 */
const BADGE_SIZES = {
  xs: {
    base: "h-4 px-1.5 py-0 text-3xs leading-none gap-1 rounded-pill",
    leadingIcon: "size-2.75",
    trailingIcon: "size-2.75",
  },
  sm: {
    base: "h-4.5 px-1.5 py-0 text-2xs leading-none gap-1 rounded-pill",
    leadingIcon: "size-3",
    trailingIcon: "size-3",
  },
  md: {
    base: "h-5.5 px-2 py-0 text-xs leading-none gap-1.25 rounded-pill",
    leadingIcon: "size-3.25",
    trailingIcon: "size-3.25",
  },
  lg: {
    base: "h-6.5 px-2.5 py-0 text-xs leading-none gap-1.5 rounded-pill",
    leadingIcon: "size-3.5",
    trailingIcon: "size-3.5",
  },
  xl: {
    base: "h-7 px-3 py-0 text-md leading-none gap-1.5 rounded-pill",
    leadingIcon: "size-3.75",
    trailingIcon: "size-3.75",
  },
};

/**
 * `square` is the 5px-radius chip (counts, mono tags), keeping the size
 * padding instead of Nuxt UI's padding-only square.
 */
const BADGE_SQUARE_COMPOUNDS = [
  { size: "xs", square: true, class: "px-1 py-0 rounded-sm" },
  { size: "sm", square: true, class: "px-1.5 py-0 rounded-sm" },
  { size: "md", square: true, class: "px-2 py-0 rounded-sm" },
  { size: "lg", square: true, class: "px-2.5 py-0 rounded-sm" },
  { size: "xl", square: true, class: "px-3 py-0 rounded-sm" },
];

/**
 * The DMS's `ui.badge`, extending Nuxt UI's default: pill heights by size,
 * the 5px-radius square chip and the semantic solid fills.
 */
export const BADGE_UI = {
  slots: {
    base: `font-semibold whitespace-nowrap ${atomClassOf("badge")}`,
  },
  variants: {
    size: BADGE_SIZES,
  },
  compoundVariants: [
    {
      color: "primary",
      variant: "solid",
      class: "bg-(--dms-accent-fill) text-(--dms-accent-on-fill)",
    },
    ...SOLID_FILL_COMPOUNDS,
    ...BADGE_SQUARE_COMPOUNDS,
    ...variantMarkers("base", ["solid", "outline", "soft", "subtle"]),
    ...colorMarkers("base"),
    squareMarker("base"),
  ],

  defaultVariants: {
    variant: "soft",
  },
};

/**
 * The DMS's own `ui.card` for Nuxt UI's `UCard`: the card head, body and
 * muted footer, and an outline card that matches `DMS_CARD`.
 */
export const CARD_UI = {
  slots: {
    root: atomClassOf("card"),
    header:
      "flex items-center gap-2.5 min-h-12 py-2 ps-4.5 pe-4 sm:ps-4.5 sm:pe-4",
    title: `${EYEBROW_CLASS} text-muted`,
    description: "mt-0.5 text-md",
    body: "p-4.5 sm:p-5",
    footer: "flex items-center gap-2 px-4 py-2.5 sm:px-4 bg-(--dms-bg-muted)",
  },
  variants: {
    variant: {
      outline: {
        root: "rounded-(--dms-radius-card) bg-(--dms-surface-card) dms-surface-backdrop ring-(length:--dms-card-border-width) ring-default shadow-(--dms-card-shadow)",
      },
    },
  },
};

/**
 * A plain UTable reads like the DMS table (`TableRoot`):
 * mono eyebrow headers on the muted band, 44px rows on hairline dividers,
 * the accent tint and a 2px accent edge on selected rows, the 2px accent
 * loading bar under the header and 18px outer gutters.
 */
export const TABLE_UI = {
  slots: {
    root: "outline-(--dms-accent-tint-strong)",
    th: `${EYEBROW_CLASS} h-9 px-3.5 py-0 first:ps-4.5 last:pe-4 bg-(--dms-bg-muted) border-b-thin border-default text-dimmed`,
    td: "h-11 px-3.5 py-0 first:ps-4.5 last:pe-4 text-md text-toned",
    tbody:
      "divide-(--ui-border-muted) [&>tr]:data-[selectable=true]:hover:bg-elevated/60 [&>tr]:data-[selectable=true]:outline-(--dms-accent-tint-strong)",
    tr: "data-[selected=true]:bg-(--dms-accent-tint) data-[selected=true]:relative data-[selected=true]:[&>td:first-child]:before:absolute data-[selected=true]:[&>td:first-child]:before:inset-y-0 data-[selected=true]:[&>td:first-child]:before:start-0 data-[selected=true]:[&>td:first-child]:before:w-0.5 data-[selected=true]:[&>td:first-child]:before:bg-(--dms-accent)",
    separator: "hidden",
    empty: "py-11 text-md text-muted",
    loading: "py-11",
  },
  variants: {
    sticky: {
      true: { thead: "bg-(--dms-bg-muted)" },
      header: { thead: "bg-(--dms-bg-muted)" },
    },
    loading: {
      true: { thead: "after:bottom-0 after:h-0.5" },
    },
  },
  compoundVariants: [
    {
      loading: true,
      loadingColor: "primary",
      class: { thead: "after:bg-(--dms-accent-fill)" },
    },
  ],
};
