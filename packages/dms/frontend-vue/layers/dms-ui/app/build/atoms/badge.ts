/**
 * The DMS's own `ui.badge`: Nuxt UI's `UBadge` in the v2 badge look. The
 * badge atom's other renderings (`DmsStatusPill`, the pills of table cells)
 * keep their own look and take only what the app's layers set on top of it.
 *
 * Every class stays a literal string so Tailwind finds it when scanning.
 *
 * @packageDocumentation
 */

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
