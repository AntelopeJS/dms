import {
  atomClassOf,
  BADGE_UI,
  colorMarkers,
  SOLID_FILL_COMPOUNDS,
  squareMarker,
  variantMarkers,
} from "#dms-ui/app/entries/utils/nuxtUiConfig";

const BOXED_VARIANTS = ["solid", "outline", "soft", "subtle"];
const FILLED_VARIANTS = [...BOXED_VARIANTS, "ghost"];

/**
 * A boxed button is a fixed 24 / 28 / 32 / 36 / 40px control that shrinks a
 * little when pressed; an icon-only one is an exact square of that height.
 */
const BUTTON_BOX_COMPOUNDS = [
  {
    variant: BOXED_VARIANTS,
    class:
      "active:scale-[0.98] disabled:active:scale-100 aria-disabled:active:scale-100",
  },
  { size: "xs", variant: BOXED_VARIANTS, class: "h-6 py-0" },
  { size: "sm", variant: BOXED_VARIANTS, class: "h-7 py-0" },
  { size: "md", variant: BOXED_VARIANTS, class: "h-8 py-0" },
  { size: "lg", variant: BOXED_VARIANTS, class: "h-9 py-0" },
  { size: "xl", variant: BOXED_VARIANTS, class: "h-10 py-0" },
  {
    size: "xs",
    square: true,
    variant: BOXED_VARIANTS,
    class: "w-6 p-0 justify-center",
  },
  {
    size: "sm",
    square: true,
    variant: BOXED_VARIANTS,
    class: "w-7 p-0 justify-center",
  },
  {
    size: "md",
    square: true,
    variant: BOXED_VARIANTS,
    class: "w-8 p-0 justify-center",
  },
  {
    size: "lg",
    square: true,
    variant: BOXED_VARIANTS,
    class: "w-9 p-0 justify-center",
  },
  {
    size: "xl",
    square: true,
    variant: BOXED_VARIANTS,
    class: "w-10 p-0 justify-center",
  },
];

/**
 * The padding that rebuilds each boxed height on a ghost button: around one
 * line of its text, around a label of at least 20px in a square (a page
 * number), and around the size's icon in an icon-only square, split unevenly
 * where the icon's size is odd.
 */
const GHOST_PADDING = [
  { size: "xs", text: "py-1", label: "px-0.5 py-1 leading-4", icon: "p-1.25" },
  {
    size: "sm",
    text: "py-1.5",
    label: "px-1 py-1.5 leading-4",
    icon: "ps-1.5 pe-1.75 pt-1.5 pb-1.75",
  },
  { size: "md", text: "py-1.5", label: "px-1.5 py-1.5 leading-5", icon: "p-2" },
  {
    size: "lg",
    text: "py-2",
    label: "px-2 py-2 leading-5",
    icon: "ps-2.25 pe-2.5 pt-2.25 pb-2.5",
  },
  {
    size: "xl",
    text: "py-2.5",
    label: "px-2.5 py-2.5 leading-5",
    icon: "p-2.75",
  },
];

/**
 * A ghost button has no fixed height, width or press scale: its padding
 * gives it the boxed heights, so a caller's own padding or height sizes it.
 */
const BUTTON_GHOST_COMPOUNDS = [
  { variant: "ghost", square: true, class: "justify-center" },
  ...GHOST_PADDING.flatMap(({ size, text, label, icon }) => [
    { size, variant: "ghost", square: false, class: text },
    {
      size,
      variant: "ghost",
      square: true,
      leading: false,
      trailing: false,
      class: label,
    },
    { size, variant: "ghost", square: true, leading: true, class: icon },
    {
      size,
      variant: "ghost",
      square: true,
      leading: false,
      trailing: true,
      class: icon,
    },
  ]),
];

const buttonTheme = {
  slots: {
    base: [
      "font-semibold transition",
      "disabled:opacity-50 aria-disabled:opacity-50",
      "disabled:shadow-none aria-disabled:shadow-none",
      atomClassOf("button"),
    ].join(" "),
  },
  variants: {
    size: {
      xs: {
        base: "px-2 text-xs gap-1 rounded-sm",
        leadingIcon: "size-3.5",
        trailingIcon: "size-3.5",
      },
      sm: {
        base: "px-2.5 text-xs gap-1.5",
        leadingIcon: "size-3.75",
        trailingIcon: "size-3.75",
      },
      md: {
        base: "px-3 text-md gap-1.5",
        leadingIcon: "size-4",
        trailingIcon: "size-4",
      },
      lg: {
        base: "px-3.5 text-sm gap-1.5",
        leadingIcon: "size-4.25",
        trailingIcon: "size-4.25",
      },
      xl: {
        base: "px-4 text-sm gap-2 rounded-lg",
        leadingIcon: "size-4.5",
        trailingIcon: "size-4.5",
      },
    },
  },
  compoundVariants: [
    {
      color: "primary",
      variant: "solid",
      class:
        "bg-(--dms-accent-fill) bg-(image:--dms-accent-fill-image) text-(--dms-accent-on-fill) hover:bg-(--dms-accent-fill-hover) active:bg-(--dms-accent-fill-hover) hover:bg-(image:--dms-accent-fill-hover-image) active:bg-(image:--dms-accent-fill-hover-image) disabled:bg-(--dms-accent-fill) aria-disabled:bg-(--dms-accent-fill) disabled:bg-(image:--dms-accent-fill-image) aria-disabled:bg-(image:--dms-accent-fill-image) inset-shadow-2xs inset-shadow-(color:--color-on-media-overlay)/25",
    },
    ...SOLID_FILL_COMPOUNDS,

    { variant: BOXED_VARIANTS, class: "shadow-(--dms-control-shadow-flat)" },
    {
      color: "primary",
      variant: "solid",
      class: "shadow-(--dms-accent-fill-shadow)",
    },
    {
      color: "neutral",
      variant: "outline",
      class:
        "bg-default text-highlighted ring-accented shadow-(--dms-control-shadow) hover:bg-elevated active:bg-elevated data-[state=open]:bg-elevated",
    },
    {
      color: "neutral",
      variant: "soft",
      class:
        "text-highlighted hover:bg-accented active:bg-accented data-[state=open]:bg-accented",
    },

    {
      color: "neutral",
      variant: "ghost",
      class:
        "hover:text-highlighted data-[state=open]:bg-elevated data-[state=open]:text-highlighted",
    },
    ...BUTTON_BOX_COMPOUNDS,
    ...BUTTON_GHOST_COMPOUNDS,

    {
      variant: "link",
      class:
        "p-0 underline decoration-transparent underline-offset-[3px] hover:decoration-current",
    },
    ...variantMarkers("base", [...FILLED_VARIANTS, "link"]),
    ...colorMarkers("base"),
    squareMarker("base"),
  ],
};

const kbdTheme = {
  base: "font-label font-semibold tracking-wide rounded-sm",
  variants: {
    size: {
      sm: "h-4.25 min-w-4.25 px-1 text-3xs",
      md: "h-5 min-w-5 px-1.25 text-2xs",
      lg: "h-7 min-w-7.5 px-2 text-xs rounded-md",
    },
  },
  compoundVariants: [
    {
      color: "neutral",
      variant: "outline",
      class:
        "bg-default text-muted ring-accented relative after:absolute after:inset-x-px after:bottom-0 after:h-px after:bg-(--ui-border-accented) after:content-['']",
    },
    { color: "neutral", variant: "soft", class: "bg-accented text-toned" },
  ],
};

/** Pill tabs track the button heights: 24/28/32/36/40 px lists. */
const TABS_SIZES = {
  xs: {
    trigger: "h-4.5 px-2 py-0 text-xs gap-1",
    leadingIcon: "size-3.5",
  },
  sm: {
    trigger: "h-5.5 px-2 py-0 text-xs gap-1.5",
    leadingIcon: "size-3.5",
  },
  md: {
    trigger: "h-6.5 px-2.5 py-0 text-md gap-1.5",
    leadingIcon: "size-3.75",
  },
  lg: {
    trigger: "h-7.5 px-3 py-0 text-sm gap-2",
    leadingIcon: "size-4",
  },
  xl: {
    trigger: "h-8.5 px-3.5 py-0 text-sm gap-2",
    leadingIcon: "size-4.25",
  },
};

const TABS_PILL_COMPOUNDS = [
  {
    color: "neutral",
    variant: "pill",
    class: {
      indicator: "bg-default",
      trigger:
        "data-[state=active]:text-highlighted in-[[data-slot=list]:not(:has([data-slot=indicator]))]:data-[state=active]:before:bg-default",
    },
  },
  {
    color: "primary",
    variant: "pill",
    class: {
      indicator:
        "bg-(--dms-accent-tint-strong) ring-(--dms-accent-line) shadow-none",
      trigger:
        "data-[state=active]:text-primary in-[[data-slot=list]:not(:has([data-slot=indicator]))]:data-[state=active]:before:bg-(--dms-accent-tint-strong)",
    },
  },
];

/** Link tabs: 32/38/44 px rows with a 2px accent underline, ink label. */
const TABS_LINK_COMPOUNDS = [
  {
    variant: "link",
    class: {
      list: "p-0 gap-4.5",
      trigger: "px-0.5 rounded-none",
    },
  },
  {
    variant: "link",
    orientation: "horizontal",
    class: { indicator: "h-0.5 rounded-t-xs rounded-b-none" },
  },
  { variant: "link", size: ["xs", "sm"], class: { trigger: "h-8" } },
  { variant: "link", size: "md", class: { trigger: "h-9.5" } },
  { variant: "link", size: ["lg", "xl"], class: { trigger: "h-11" } },

  {
    color: ["primary", "secondary", "success", "info", "warning", "error"],
    variant: "link",
    class: { trigger: "data-[state=active]:text-highlighted" },
  },
];

const tabsTheme = {
  slots: {
    trigger: "data-[state=active]:font-semibold",

    trailingBadge:
      "font-label text-2xs h-4 px-1.25 rounded-(--dms-radius-tab-badge) ring-0 bg-elevated text-dimmed group-data-[state=active]:bg-(--dms-accent-tint) group-data-[state=active]:text-primary",
  },
  variants: {
    variant: {
      pill: {
        list: "bg-(--dms-bg-muted) ring ring-inset ring-default p-0.75 gap-0.5 rounded-(--dms-radius-tab-list)",
        indicator:
          "ring ring-accented shadow-(--dms-control-shadow-tile) rounded-(--dms-radius-tab)",
        trigger: "rounded-(--dms-radius-tab) before:rounded-(--dms-radius-tab)",
      },
    },

    orientation: {
      vertical: { root: "items-start" },
    },
    size: TABS_SIZES,
  },
  compoundVariants: [
    {
      orientation: "horizontal",
      variant: "pill",
      class: { indicator: "inset-y-0.75" },
    },

    {
      orientation: "horizontal",
      class: {
        list: "overflow-x-auto [scrollbar-width:none]",
        trigger: "shrink-0",
      },
    },

    {
      orientation: "horizontal",
      variant: "link",
      class: {
        list: "overflow-y-hidden border-b-thin border-default",
        indicator: "bottom-0",
      },
    },
    ...TABS_PILL_COMPOUNDS,
    ...TABS_LINK_COMPOUNDS,
  ],
};

/**
 * Nuxt UI themes of the action and label primitives (DMS design v2, mockup
 * components/button.html, badge.html, kbd.html and tabs.html), spread into
 * the app config `ui` key. Each entry extends the Nuxt UI default theme: slot
 * and variant classes are appended and tailwind-merged over it, and compound
 * variants run after the defaults, so they win over them.
 *
 * Every class stays a literal string so Tailwind finds it when scanning.
 *
 * Action and label primitive themes, spread into `ui` of the app config.
 */
export const actionsTheme = {
  button: buttonTheme,
  badge: BADGE_UI,
  kbd: kbdTheme,
  tabs: tabsTheme,
};
