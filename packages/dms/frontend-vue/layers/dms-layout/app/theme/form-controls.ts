import {
  checkboxTheme,
  radioGroupTheme,
  checkboxGroupTheme,
  switchTheme,
} from "./choice-controls";
import {
  atomClassOf,
  leadingMarker,
} from "#dms-ui/app/entries/utils/nuxtUiConfig";
import { pinInputTheme } from "./pin-input";
import { LABEL_MARKER_CLASS } from "#dms-ui/app/entries/utils/eyebrow";

/**
 * v2 field surface: the recessed --dms-bg-field on a 1px accented border
 * with the xs shadow, a stronger border on hover and the muted band when
 * disabled. Select triggers repeat it so they never differ from a text input.
 */
const FIELD_OUTLINE = [
  "bg-(--dms-bg-field) ring-accented shadow-(--dms-control-shadow)",
  "hover:bg-(--dms-bg-field) hover:ring-(--dms-field-border-hover)",
  "disabled:bg-(--dms-bg-muted) disabled:shadow-none disabled:hover:ring-accented",
].join(" ");

/**
 * v2 `.input--soft` (dense filter bars): the hover tint, no border or
 * shadow, a stronger tint on hover. `.input--ghost` (inline editing):
 * transparent until hovered (inline editing, selects set in a sentence).
 * Soft goes back to the field surface with the accent border once focused
 * or open; ghost only shows the accent border on keyboard focus.
 */
const FIELD_SOFT = [
  "bg-elevated shadow-none hover:bg-accented/60 disabled:bg-elevated/60",
  "focus:bg-(--dms-bg-field) focus-visible:ring focus-visible:ring-inset",
  "data-[state=open]:bg-(--dms-bg-field) data-[state=open]:ring data-[state=open]:ring-inset",
].join(" ");

const FIELD_GHOST = [
  "bg-transparent shadow-none hover:bg-elevated disabled:bg-transparent",
  "focus-visible:ring focus-visible:ring-inset data-[state=open]:bg-elevated",
].join(" ");

/** Every text control and select trigger shares the three v2 field looks. */
const FIELD_VARIANTS = {
  outline: FIELD_OUTLINE,
  soft: FIELD_SOFT,
  ghost: FIELD_GHOST,
};

const FIELD_DISABLED = "disabled:opacity-50";

/**
 * Focus keeps Nuxt UI's accent border plus 3px outline, tinted with the v2
 * halo; an invalid field (UFormField sets color "error" and highlight) keeps
 * its error border on hover and gets the error halo.
 */
const FIELD_STATE_COMPOUNDS = [
  {
    color: "primary",
    variant: ["outline", "subtle", "soft", "ghost"],
    class: "outline-(--dms-accent-tint-strong)",
  },
  {
    color: "error",
    variant: ["outline", "subtle", "soft", "ghost"],
    class: "outline-(--dms-error-tint)",
  },

  {
    color: "primary",
    variant: ["soft", "ghost"],
    class: "focus-visible:ring-primary data-[state=open]:ring-primary",
  },
  {
    color: "error",
    variant: ["soft", "ghost"],
    class: "focus-visible:ring-error data-[state=open]:ring-error",
  },
  { color: "primary", highlight: true, class: "hover:ring-primary" },
  { color: "error", highlight: true, class: "hover:ring-error" },
];

/**
 * v2 field text: 12 / 12.5 / 13 / 14 / 15px for the 24 / 28 / 32 / 36 / 40px
 * heights, from the md breakpoint up. Below it Nuxt UI keeps 16px so iOS does
 * not zoom into a focused field; line heights stay, so heights do not move.
 */
const FIELD_TEXT_COMPOUNDS = [
  { fixed: false, size: "sm", class: "md:text-xs" },
  { fixed: false, size: "md", class: "md:text-md" },
  { fixed: false, size: "xl", class: "md:text-sm" },
];

/**
 * The compact xs text field: its 12px size sits on the root, where a
 * caller's class replaces it, and the field inherits it on every breakpoint
 * over its own 16px line, so it stays 24px tall.
 */
const INPUT_COMPACT_TEXT_COMPOUND = {
  size: "xs",
  class: {
    root: "text-xs",
    base: "text-[length:inherit] md:text-[length:inherit] leading-4",
  },
};

/** Room for a 16px icon plus the v2 8px gap after the side padding. */
const FIELD_ICON_PADDING_COMPOUNDS = [
  { leading: true, size: "sm", class: "ps-7.5" },
  { leading: true, size: "md", class: "ps-8.5" },
  { leading: true, size: "lg", class: "ps-9" },
  { leading: true, size: "xl", class: "ps-9.5" },
  { trailing: true, size: "sm", class: "pe-7.5" },
  { trailing: true, size: "md", class: "pe-8.5" },
  { trailing: true, size: "lg", class: "pe-9" },
  { trailing: true, size: "xl", class: "pe-9.5" },
];

const FIELD_SIZES = {
  sm: { base: "px-2", leading: "ps-2", trailing: "pe-2" },
  md: { leadingIcon: "size-4", trailingIcon: "size-4" },
  lg: { leadingIcon: "size-4", trailingIcon: "size-4" },
  xl: { leadingIcon: "size-4.5", trailingIcon: "size-4.5" },
};

const inputTheme = {
  slots: { base: FIELD_DISABLED },
  variants: { variant: FIELD_VARIANTS, size: FIELD_SIZES },
  compoundVariants: [
    ...FIELD_STATE_COMPOUNDS,
    ...FIELD_TEXT_COMPOUNDS,
    ...FIELD_ICON_PADDING_COMPOUNDS,
  ],
};

/**
 * Select-like triggers: the input scale with explicit line heights, so a
 * select is as tall as the text field beside it. Below md they keep the
 * input's 16px (14px for sm), as a text field does, so a form on a phone
 * reads in one size.
 */
const SELECT_TRIGGER_SIZES = {
  sm: { base: "px-2 text-sm/4 md:text-xs/4" },
  md: { base: "text-base/5 md:text-md/5" },
  xl: { base: "text-base/6 md:text-sm/6" },
};

/**
 * v2 menu panel: card surface, accented hairline, 10px radius, pop shadow;
 * 30px items with a 6px hover tint, mono eyebrow group labels and the
 * selected check in the accent.
 */
const SELECT_MENU_SLOTS = {
  base: FIELD_DISABLED,
  content:
    "bg-(--dms-surface-popover) dms-surface-backdrop ring-accented rounded-lg shadow-(--shadow-lg)",
  label: `${LABEL_MARKER_CLASS} font-label font-semibold uppercase tracking-widest text-dimmed`,
  item: "text-toned before:rounded-sm data-highlighted:not-data-disabled:before:bg-elevated",
  itemTrailingIcon: "text-primary",
};

const SELECT_MENU_SIZES = {
  ...SELECT_TRIGGER_SIZES,
  md: {
    ...SELECT_TRIGGER_SIZES.md,
    label: "px-2 pt-2 pb-1 text-2xs/4",
    item: "px-2 py-1.25 text-md/5 gap-2",
    itemLeadingIcon: "size-4",
    itemLeadingChip: "size-4",
    itemTrailingIcon: "size-4",
    empty: "text-md",
    leadingIcon: "size-4",
    trailingIcon: "size-4",
  },
};

const selectTheme = {
  slots: SELECT_MENU_SLOTS,
  variants: { variant: FIELD_VARIANTS, size: SELECT_MENU_SIZES },
  compoundVariants: [...FIELD_STATE_COMPOUNDS, ...FIELD_ICON_PADDING_COMPOUNDS],
};

/**
 * Number field: the compact v2 stepper, a bordered 24px column of carets
 * flush with the right edge, and tabular figures.
 */
const STEPPER_BUTTON =
  "[&>button]:size-full [&>button]:justify-center [&>button]:rounded-none [&>button]:p-0 [&>button]:text-muted [&>button]:hover:bg-elevated [&>button]:hover:text-highlighted [&>button_svg]:size-3";

const inputNumberTheme = {
  slots: { base: `${FIELD_DISABLED} tabular-nums` },
  variants: {
    variant: FIELD_VARIANTS,
    size: { sm: "px-2" },
    orientation: {
      vertical: {
        increment: `top-px end-px h-[calc(50%_-_1px)] w-6 pe-0 scale-100 overflow-hidden rounded-se-md border-s-thin border-b-thin border-accented ${STEPPER_BUTTON}`,
        decrement: `bottom-px end-px h-[calc(50%_-_1px)] w-6 pe-0 scale-100 overflow-hidden rounded-ee-md border-s-thin border-accented ${STEPPER_BUTTON}`,
      },
    },
  },
  compoundVariants: [
    ...FIELD_STATE_COMPOUNDS,
    ...FIELD_TEXT_COMPOUNDS,
    { orientation: "vertical", increment: true, size: "sm", class: "pe-8" },
    { orientation: "vertical", increment: true, size: "md", class: "pe-8.5" },
    { orientation: "vertical", increment: true, size: "lg", class: "pe-9" },

    {
      variant: ["soft", "ghost"],
      orientation: "vertical",
      class: {
        increment: "border-transparent",
        decrement: "border-transparent",
      },
    },
  ],
};

/** v2 tags: 22px chips on the pressed tint, with a small ghost delete. */
const inputTagsTheme = {
  slots: {
    base: FIELD_DISABLED,
    item: "h-5.5 rounded-sm ring-0 bg-accented text-toned font-medium ps-2 pe-1",
    itemDelete: "rounded-sm",
  },
  variants: {
    variant: FIELD_VARIANTS,
    size: { md: { item: "text-xs", itemDeleteIcon: "size-3" } },
  },
  compoundVariants: [...FIELD_STATE_COMPOUNDS, ...FIELD_TEXT_COMPOUNDS],
};

/**
 * Date field: the text-field looks with mono tabular segments; the focused
 * segment takes the accent tint. Nuxt UI turns `focus:` into `has-focus:`
 * on this root (a div around the segments), so the soft and ghost focus
 * states are spelled out here.
 */
const inputDateTheme = {
  slots: {
    base: "tabular-nums data-disabled:opacity-50",
    segment:
      "rounded-sm font-label focus:bg-(--dms-accent-tint-strong) focus:text-highlighted data-[segment=literal]:text-dimmed",
  },
  variants: {
    variant: {
      outline: FIELD_OUTLINE,
      soft: "bg-elevated shadow-none hover:bg-accented/60 has-focus:bg-(--dms-bg-field) has-focus-visible:ring has-focus-visible:ring-inset",
      ghost:
        "bg-transparent shadow-none hover:bg-elevated has-focus-visible:ring has-focus-visible:ring-inset",
    },
    size: FIELD_SIZES,
  },
  compoundVariants: [
    {
      color: "primary",
      variant: ["outline", "subtle", "soft", "ghost"],
      class: "outline-(--dms-accent-tint-strong)",
    },
    {
      color: "error",
      variant: ["outline", "subtle", "soft", "ghost"],
      class: "outline-(--dms-error-tint)",
    },
    {
      color: "primary",
      variant: ["soft", "ghost"],
      class: "has-focus-visible:ring-primary",
    },
    {
      color: "error",
      variant: ["soft", "ghost"],
      class: "has-focus-visible:ring-error",
    },
    { color: "primary", highlight: true, class: "hover:ring-primary" },
    { color: "error", highlight: true, class: "hover:ring-error" },
    ...FIELD_TEXT_COMPOUNDS,
    {
      variant: ["outline", "soft", "subtle", "ghost", "none"],
      class: {
        segment:
          "focus:bg-(--dms-accent-tint-strong) group-hover:focus:bg-(--dms-accent-tint-strong)",
      },
    },
  ],
};

/**
 * v2 field chrome: 13px/550 label in ink, 12.5px muted description and help,
 * the "Optional" hint in mono and a 12.5px error line led by the warning
 * icon. Form.vue fills the error slot with that icon itself (the slot then
 * renders even without an error, hence empty:hidden); any other field gets
 * it drawn before its text, so every field error reads the same.
 */
const FIELD_ERROR_ICON =
  "before:size-3.5 before:shrink-0 before:bg-current before:content-[''] before:[mask:var(--dms-icon-warning-circle)_center/contain_no-repeat] has-[svg]:before:hidden";

const formFieldTheme = {
  slots: {
    label: "text-md font-semibold text-highlighted",
    description: "text-xs text-muted",
    hint: "font-label text-2xs font-medium text-dimmed",
    error: `mt-1.5 flex items-center gap-1.5 text-xs text-error empty:hidden ${FIELD_ERROR_ICON}`,
    help: "mt-1.5 text-xs text-muted",
  },
  variants: { orientation: { vertical: { container: "mt-1.5" } } },
};

/** v2 slider: 6px track on the pressed tint, accent-fill range and ring. */
const sliderTheme = {
  slots: { thumb: "bg-default shadow-(--dms-control-shadow-tile)" },
  variants: {
    color: {
      primary: {
        range: "bg-(--dms-accent-fill)",
        thumb: "ring-(--dms-accent-fill) outline-(--dms-accent-tint-strong)",
      },
    },
  },
  compoundVariants: [
    { orientation: "horizontal", size: "md", class: { track: "h-1.5" } },
  ],
};

/**
 * v2 calendar: mono day cells with a 7px radius, the accent hairline on
 * today and the solid accent fill on the selected day.
 */
const calendarTheme = {
  slots: {
    headingLabel: "font-semibold text-highlighted",
    cellTrigger: "font-label font-medium",
  },
  variants: {
    color: {
      primary: {
        headCell: `${LABEL_MARKER_CLASS} font-label text-3xs font-semibold uppercase tracking-wider text-dimmed`,
      },
    },
    view: {
      day: { cellTrigger: "rounded-md data-outside-view:text-dimmed" },
    },
    size: { md: { cell: "text-xs", headingLabel: "text-md" } },
  },
  compoundVariants: [
    {
      color: "primary",
      variant: "solid",
      class: {
        cellTrigger:
          "text-toned data-selected:bg-(--dms-accent-fill) data-selected:text-(--dms-accent-on-fill) data-selected:font-bold data-selected:shadow-(--dms-fill-highlight) data-today:not-data-selected:text-primary data-today:not-data-selected:ring data-today:not-data-selected:ring-inset data-today:not-data-selected:ring-(--dms-accent-line) data-highlighted:bg-(--dms-accent-tint-strong) hover:not-data-selected:bg-elevated",
      },
    },
  ],
};

/**
 * v2 dropzone: dashed strongest border on the field surface, 10px radius;
 * dragging turns it into a solid accent border on the accent tint.
 */
const fileUploadTheme = {
  slots: {
    base: "bg-(--dms-bg-field) border-(--dms-border-top) rounded-lg hover:bg-elevated/40",
    label: "font-semibold text-highlighted",
    description: "font-label text-xs text-dimmed",
    file: "bg-default",
  },
  variants: {
    dropzone: {
      true: "data-[dragging=true]:border-solid data-[dragging=true]:border-primary data-[dragging=true]:bg-(--dms-accent-tint) data-[dragging=true]:text-primary data-[dragging=true]:shadow-halo-lg",
    },
    layout: { list: { file: "border-default rounded-md" } },
  },
  compoundVariants: [
    { color: "primary", class: "outline-(--dms-accent-tint-strong)" },
  ],
};

/**
 * Nuxt UI themes of the form controls (DMS design v2, mockup
 * components/input.html, select.html, checkbox.html and form.html), spread
 * into the app config `ui` key. Each entry extends the Nuxt UI default theme:
 * slot and variant classes are appended and tailwind-merged over it.
 *
 * Every class stays a literal string so Tailwind finds it when scanning.
 */
export const formControlsTheme = {
  input: {
    ...inputTheme,
    slots: { ...inputTheme.slots, root: atomClassOf("input") },
    compoundVariants: [
      ...inputTheme.compoundVariants,
      INPUT_COMPACT_TEXT_COMPOUND,
      leadingMarker("root"),
    ],
  },
  textarea: {
    ...inputTheme,
    variants: {
      ...inputTheme.variants,
      size: { ...FIELD_SIZES, md: { ...FIELD_SIZES.md, base: "py-2" } },
    },
  },
  inputMenu: inputTheme,
  inputNumber: inputNumberTheme,
  inputTags: inputTagsTheme,
  inputDate: inputDateTheme,
  pinInput: pinInputTheme,
  select: selectTheme,
  selectMenu: {
    ...selectTheme,
    slots: {
      ...SELECT_MENU_SLOTS,
      input: "border-b-thin border-default [&_input]:h-9",
    },
  },
  checkbox: checkboxTheme,
  radioGroup: radioGroupTheme,
  checkboxGroup: checkboxGroupTheme,
  switch: switchTheme,
  formField: formFieldTheme,
  slider: sliderTheme,
  calendar: calendarTheme,
  fileUpload: fileUploadTheme,
};
