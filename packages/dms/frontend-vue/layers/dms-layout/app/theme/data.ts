import { TABLE_UI } from "#dms-ui/app/entries/utils/nuxtUiConfig";
import { EYEBROW_CLASS } from "#dms-ui/app/entries/utils/eyebrow";

/**
 * v2 tree picker (`.tree__row`): 30px rows with a 6px hover box, ink-2
 * labels, 15px muted icons, a small dimmed caret and 22px indent steps
 * without a guide line; the selected row takes the accent tint and ink.
 */
const treeTheme = {
  slots: {
    listWithChildren: "border-s-0",
    itemWithChildren: "ps-0 ms-0",
    link: "text-toned before:inset-y-0 before:rounded-sm",
    linkLeadingIcon: "text-muted",
    linkTrailingIcon: "text-dimmed",
  },
  variants: {
    color: {
      primary: { link: "before:outline-(--dms-accent-tint-strong)" },
    },
    size: {
      sm: {
        listWithChildren: "ms-5",
        link: "h-7 px-2 py-0 text-xs gap-2",
        linkLeadingIcon: "size-3.5",
        linkTrailingIcon: "size-3",
      },
      md: {
        listWithChildren: "ms-5.5",
        link: "h-7.5 px-2 py-0 text-md gap-2",
        linkLeadingIcon: "size-3.75",
        linkTrailingIcon: "size-3.5",
      },
      lg: {
        listWithChildren: "ms-6",
        link: "h-8 px-2.5 py-0 text-sm gap-2",
        linkLeadingIcon: "size-4",
        linkTrailingIcon: "size-3.5",
      },
    },
  },
  compoundVariants: [
    {
      color: "primary",
      selected: true,
      class: {
        link: "before:bg-(--dms-accent-tint) text-primary",
        linkLeadingIcon: "text-primary",
      },
    },
    {
      selected: false,
      disabled: false,
      class: { link: "hover:before:bg-elevated" },
    },
  ],
};

/**
 * v2 dots (`.notif-dot`): the accent fill ringed by the surface it sits on,
 * mono counts in the fill ink.
 */
const chipTheme = {
  slots: {
    base: "ring-2 ring-(--ui-bg) font-label font-semibold",
  },
  variants: {
    color: {
      primary: "bg-(--dms-accent-fill) text-(--dms-accent-on-fill)",
      error: "text-(--ui-on-error)",
    },
  },
};

/** Hairline rules; a label reads as the mono eyebrow (auth "or" divider). */
const separatorTheme = {
  slots: {
    container: `${EYEBROW_CLASS} text-dimmed`,
    label: "text-2xs",
    icon: "size-4 text-dimmed",
  },
  variants: {
    color: {
      neutral: { border: "border-default" },
    },
  },
};

/**
 * v2 empty state (`.tempty`): a 44px icon well on the card surface, 14px
 * semibold title, 13px muted description, actions under it.
 */
const emptyTheme = {
  slots: {
    root: "gap-3 rounded-(--dms-radius-card)",
    avatar:
      "rounded-lg bg-default bg-none ring ring-inset ring-accented shadow-(--dms-control-shadow-tile) [&_[data-slot=icon]]:text-muted",
    title: "font-semibold text-highlighted",
    description: "text-muted",
    actions: "mt-1",
  },
  variants: {
    size: {
      md: {
        avatar: "size-11 text-xl",
        title: "text-sm",
        description: "text-md",
      },
    },
    variant: {
      outline: {
        root: "bg-(--dms-surface-card) dms-surface-backdrop ring-(length:--dms-card-border-width) ring-default shadow-(--dms-card-shadow)",
      },
      soft: { root: "bg-(--dms-bg-muted)", description: "text-muted" },
      subtle: {
        root: "bg-(--dms-bg-muted) ring ring-default",
        description: "text-muted",
      },
    },
  },
};

/**
 * Nuxt UI themes of the data display primitives (DMS design v2: the mockup's
 * table, form tree picker, shell dots and auth separator), spread into the app
 * config `ui` key. Each entry extends the Nuxt UI default theme: slot and
 * variant classes are appended and tailwind-merged over it, and compound
 * variants run after the defaults.
 *
 * Every class stays a literal string so Tailwind finds it when scanning.
 */
export const dataTheme = {
  table: TABLE_UI,
  tree: treeTheme,
  chip: chipTheme,
  separator: separatorTheme,
  empty: emptyTheme,
};
