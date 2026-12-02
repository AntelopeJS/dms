/**
 * The DMS's own `ui.badge`: Nuxt UI's `UBadge` in the v2 badge look. The
 * badge atom's other renderings (`DmsStatusPill`, the pills of table cells)
 * keep their own look and take only what the app's layers set on top of it.
 *
 * Every class stays a literal string so Tailwind finds it when scanning.
 *
 * @packageDocumentation
 */

import { tv } from "tailwind-variants";

/** Semantic fills that are not the accent: bright steps with dark ink, as the accent fill. */
export const SOLID_FILL_COMPOUNDS = [
  {
    color: "secondary",
    variant: "solid",
    class:
      "bg-(--ui-color-secondary-400) text-(--ui-color-secondary-950) hover:bg-(--ui-color-secondary-300) active:bg-(--ui-color-secondary-300) disabled:bg-(--ui-color-secondary-400) aria-disabled:bg-(--ui-color-secondary-400)",
  },
  {
    color: "success",
    variant: "solid",
    class:
      "bg-(--ui-color-success-500) text-(--ui-color-success-950) hover:bg-(--ui-color-success-400) active:bg-(--ui-color-success-400) disabled:bg-(--ui-color-success-500) aria-disabled:bg-(--ui-color-success-500)",
  },
  {
    color: "info",
    variant: "solid",
    class:
      "bg-(--ui-color-info-400) text-(--ui-color-info-950) hover:bg-(--ui-color-info-300) active:bg-(--ui-color-info-300) disabled:bg-(--ui-color-info-400) aria-disabled:bg-(--ui-color-info-400)",
  },
  {
    color: "warning",
    variant: "solid",
    class:
      "bg-(--ui-color-warning-400) text-(--ui-color-warning-950) hover:bg-(--ui-color-warning-300) active:bg-(--ui-color-warning-300) disabled:bg-(--ui-color-warning-400) aria-disabled:bg-(--ui-color-warning-400)",
  },

  {
    color: "error",
    variant: "solid",
    class:
      "bg-(--ui-color-error-500) text-white hover:bg-(--ui-color-error-400) active:bg-(--ui-color-error-400) disabled:bg-(--ui-color-error-500) aria-disabled:bg-(--ui-color-error-500)",
  },
];

/** v2 badges: pill heights 16/18/22/26/28 px, semibold 10-13 px labels. */
const BADGE_SIZES = {
  xs: {
    base: "h-4 px-1.5 py-0 text-[10px] gap-1 rounded-full",
    leadingIcon: "size-[11px]",
    trailingIcon: "size-[11px]",
  },
  sm: {
    base: "h-[18px] px-1.5 py-0 text-[10.5px] gap-1 rounded-full",
    leadingIcon: "size-3",
    trailingIcon: "size-3",
  },
  md: {
    base: "h-[22px] px-2 py-0 text-[11.5px] gap-[5px] rounded-full",
    leadingIcon: "size-[13px]",
    trailingIcon: "size-[13px]",
  },
  lg: {
    base: "h-[26px] px-2.5 py-0 text-[12.5px] gap-1.5 rounded-full",
    leadingIcon: "size-3.5",
    trailingIcon: "size-3.5",
  },
  xl: {
    base: "h-7 px-3 py-0 text-[13px] gap-1.5 rounded-full",
    leadingIcon: "size-[15px]",
    trailingIcon: "size-[15px]",
  },
};

/**
 * `square` is the 5px-radius chip (counts, mono tags), keeping the size
 * padding instead of Nuxt UI's padding-only square.
 */
const BADGE_SQUARE_COMPOUNDS = [
  { size: "xs", square: true, class: "px-1 py-0 rounded-[4px]" },
  { size: "sm", square: true, class: "px-1.5 py-0 rounded-[5px]" },
  { size: "md", square: true, class: "px-2 py-0 rounded-[5px]" },
  { size: "lg", square: true, class: "px-2.5 py-0 rounded-[5px]" },
  { size: "xl", square: true, class: "px-3 py-0 rounded-[6px]" },
];

/**
 * The DMS's `ui.badge`, extending Nuxt UI's default: pill heights by size,
 * the 5px-radius square chip and the semantic solid fills.
 */
export const BADGE_UI = {
  slots: {
    base: "font-semibold leading-none whitespace-nowrap",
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
  ],

  defaultVariants: {
    variant: "soft",
  },
};

/**
 * `DmsStatusPill`: a tone's label in a soft or outline pill, led by a dot or
 * an icon, or the coloured label alone (`text`). The tone's colours are
 * the caller's.
 */
export const STATUS_PILL = tv({
  slots: {
    base: "inline-flex items-center font-semibold whitespace-nowrap",
    dot: "relative shrink-0 rounded-full bg-current",
    halo: "absolute inset-0 rounded-full bg-current opacity-60 motion-safe:animate-ping",
    leadingIcon: "shrink-0",
    label: "",
  },
  variants: {
    variant: {
      soft: { base: "max-w-full rounded-full", label: "min-w-0 truncate" },
      outline: {
        base: "max-w-full rounded-full border bg-transparent",
        label: "min-w-0 truncate",
      },

      text: { base: "whitespace-normal" },
    },
    size: {
      sm: {
        base: "gap-1.5 text-[10px]",
        dot: "size-[5px]",
        leadingIcon: "size-3",
      },
      md: {
        base: "gap-1.5 text-[11px]",
        dot: "size-1.5",
        leadingIcon: "size-3.5",
      },
    },
    mono: {
      true: { base: "font-mono tracking-[0.02em]" },
      false: { base: "font-sans" },
    },
    uppercase: {
      true: { base: "tracking-[0.1em] uppercase" },
    },
    live: {
      true: { dot: "shadow-[0_0_8px_currentColor]" },
    },
  },
  compoundVariants: [
    { variant: ["soft", "outline"], size: "sm", class: { base: "h-5 px-2" } },
    {
      variant: ["soft", "outline"],
      size: "md",
      class: { base: "h-[22px] px-[9px]" },
    },
    { variant: "text", size: "md", class: { base: "text-[11.5px]" } },
    {
      variant: "text",
      mono: true,
      uppercase: false,
      class: { base: "font-medium tracking-normal" },
    },
    { variant: "soft", mono: false, size: "md", class: { base: "text-xs" } },
  ],
});

/**
 * The pills a table cell draws without `DmsStatusPill`: a related row or a
 * role in the outline pill, the owner's pill filled with the accent
 * (`solid`).
 */
export const CELL_PILL = tv({
  slots: {
    base: "inline-flex h-[22px] items-center gap-[5px] rounded-full border px-[9px] font-mono text-[11px] whitespace-nowrap",
    label: "truncate",
    leadingIcon: "size-3",
  },
  variants: {
    variant: {
      outline: { base: "border-accented text-toned font-[550] min-w-12" },
      solid: {
        base: "shrink-0 border-(--dms-accent-fill) bg-(--dms-accent-fill) font-[650] text-(--dms-accent-on-fill)",
      },
    },
  },
});

/** A tag of a `tags` cell: a 5px-radius chip on the raised surface. */
export const TAG_CHIP = tv({
  slots: {
    base: "inline-flex h-5 items-center rounded-[5px] border border-default bg-elevated px-1.5 text-[11.5px]",
  },
});

const SAVED_TONE = "border-success/40 bg-success/10 text-success";

/** `DmsInstantSaveBadge`: an instant-save page's save state, in its header. */
export const INSTANT_SAVE_BADGE = tv({
  slots: {
    base: "inline-flex h-7 items-center gap-[7px] rounded-full border px-[11px] text-xs font-[550] whitespace-nowrap transition-shadow duration-300",
    leadingIcon: "size-3.5 shrink-0",
  },
  variants: {
    state: {
      idle: { base: SAVED_TONE },
      saving: { base: SAVED_TONE, leadingIcon: "animate-spin" },
      saved: { base: `${SAVED_TONE} ring-success/25 ring-2` },
      error: { base: "border-error/40 bg-error/10 text-error" },
    },
  },
});
