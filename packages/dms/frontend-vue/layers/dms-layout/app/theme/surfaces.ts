/**
 * Nuxt UI themes of the surfaces and feedback primitives (DMS design v2,
 * mockup components/card.html, menu.html, modal.html, toast.html and
 * banner.html), spread into the app config `ui` key. Each entry extends the
 * Nuxt UI default theme: slot and variant classes are appended and
 * tailwind-merged over it, and compound variants run after the defaults.
 *
 * Every class stays a literal string so Tailwind finds it when scanning.
 *
 * @packageDocumentation
 */

import { CARD_UI } from "#dms-ui/app/entries/utils/nuxtUiConfig";
import { EYEBROW_CLASS } from "#dms-ui/app/entries/utils/eyebrow";
import {
  CLOSING_OVERLAY_CLASS,
  UNCOVERED_PANEL_CLASS,
} from "#dms-ui/app/entries/components/containers/constants";

/** Floating panels (menus and popovers): the popover surface, an accented hairline and the pop shadow. */
const FLOATING_SURFACE =
  "bg-(--dms-surface-popover) dms-surface-backdrop ring-accented shadow-(--dms-shadow-pop) rounded-lg";

/** Topmost overlays: the brightest border and the modal shadow. */
const OVERLAY_SURFACE =
  "bg-default ring-(--dms-border-top) shadow-(--dms-shadow-modal)";

/**
 * Every modal, slideover and drawer, the DMS's or a module's: its backdrop
 * lets clicks through as soon as it starts closing and fades out quickly,
 * and the panel animating out no longer catches them either (reka keeps
 * `pointer-events: auto` inline on both). The panel a closing dialog
 * uncovered (a drawer under a confirm) takes clicks again at once.
 */
const BACKDROP = `bg-(--dms-overlay) backdrop-blur-(--dms-blur-veil) ${CLOSING_OVERLAY_CLASS}`;
const CLOSING_PANEL = `data-[state=closed]:pointer-events-none! ${UNCOVERED_PANEL_CLASS}`;

/** Menu rows: 30px, 13px labels, 16px icons, 6px hover box. */
const MENU_MD_SIZE = {
  label: `${EYEBROW_CLASS} text-dimmed px-2 pt-2 pb-1`,
  item: "px-2 py-1.25 text-md/5 gap-2.25 before:rounded-sm",
  empty: "p-2.5 text-md",
  itemLeadingIcon: "size-4 my-0.5",
  itemTrailingIcon: "size-4 my-0.5",
  itemTrailingKbdsSize: "sm",
};

const menuTheme = {
  slots: {
    content: `min-w-48 ${FLOATING_SURFACE}`,
    separator: "-mx-1 my-1 bg-(--ui-border)",
    itemTrailing: "text-dimmed",
    itemTrailingIcon: "group-data-[state=checked]:text-primary",
  },
  variants: {
    active: {
      false: {
        item: "data-highlighted:before:bg-elevated data-[state=open]:before:bg-elevated",
        itemLeadingIcon:
          "text-muted group-data-highlighted:text-highlighted group-data-[state=open]:text-highlighted",
      },
    },
    size: {
      md: MENU_MD_SIZE,
    },
  },
};

const popoverTheme = {
  slots: {
    content: FLOATING_SURFACE,
    arrow: "stroke-(--ui-border-accented)",
  },
};

const tooltipTheme = {
  slots: {
    content:
      "bg-inverted text-inverted ring-0 rounded-sm h-auto min-h-6 px-2 py-1 text-xs font-medium shadow-(--dms-shadow-pop)",
    arrow: "fill-(--ui-bg-inverted) stroke-(--ui-bg-inverted)",
    kbds: "opacity-70 *:bg-transparent *:text-current *:ring-current/40 *:shadow-none",
  },
};

const modalTheme = {
  slots: {
    content: `bg-default divide-y-0 ${CLOSING_PANEL}`,
    header: "items-start gap-3 min-h-0 shrink-0 px-5 pt-4.5 pb-0 sm:px-5",
    title: "text-lg leading-tight font-semibold tracking-tight",
    description: "mt-1 text-md",
    body: "px-5 pt-4 pb-5 sm:px-5 sm:pt-4 sm:pb-5",
    footer:
      "justify-end gap-2 px-5 py-3 sm:px-5 border-t-thin border-default bg-(--dms-bg-muted)",
    close: "top-3.5 end-4",
  },
  variants: {
    fullscreen: {
      false: {
        content: `rounded-xl ${OVERLAY_SURFACE}`,
      },
    },
    overlay: {
      true: {
        overlay: BACKDROP,
      },
    },
  },
};

const slideoverTheme = {
  slots: {
    overlay: BACKDROP,
    content: `${OVERLAY_SURFACE} sm:shadow-(--dms-shadow-modal) ${CLOSING_PANEL}`,
    header: "px-5 sm:px-5",
    title: "text-lg leading-tight font-semibold tracking-tight",
    description: "text-md",
    body: "p-5 sm:p-5",
    footer: "justify-end gap-2 px-5 py-3 sm:px-5 bg-(--dms-bg-muted)",
  },
};

/** Drawers read as the topmost surface: 16px corners on the open edge. */
const DRAWER_EDGE_COMPOUNDS = [
  { direction: "top", inset: false, class: { content: "rounded-b-xl" } },
  { direction: "bottom", inset: false, class: { content: "rounded-t-xl" } },
  { direction: "left", inset: false, class: { content: "rounded-r-xl" } },
  { direction: "right", inset: false, class: { content: "rounded-l-xl" } },
  { inset: true, class: { content: "rounded-xl" } },
  { direction: ["top", "bottom"], class: { handle: "!w-10 !h-1" } },
];

const drawerTheme = {
  slots: {
    overlay: BACKDROP,
    content: `${OVERLAY_SURFACE} ${CLOSING_PANEL}`,
  },
  compoundVariants: DRAWER_EDGE_COMPOUNDS,
};

/**
 * v2 toast (mockup components/toast.html): elevated card, coloured icon on a
 * neutral surface, actions under the text, a ghost close in the corner and a
 * 2px duration bar along the bottom edge.
 */
const toastTheme = {
  slots: {
    root: "rounded-(--dms-radius-card) bg-default ring-(length:--dms-card-border-width) ring-accented shadow-(--dms-shadow-pop) p-3.5 ps-4 gap-3",
    title: "text-md/snug font-semibold",
    description: "text-md/normal",
    icon: "size-4.5 mt-px",
    actions: "gap-1.5",

    close:
      "-mt-1 -me-1.5 p-1 rounded-md text-dimmed hover:text-highlighted hover:bg-elevated [&_[data-slot=leadingIcon]]:size-4",

    progress:
      "[&_[data-slot=base]]:h-0.5 [&_[data-slot=base]]:rounded-none [&_[data-slot=base]]:bg-(--ui-border-muted) [&_[data-slot=indicator]]:rounded-none",
  },
  variants: {
    title: {
      true: { description: "mt-0.5" },
    },
    orientation: {
      vertical: { actions: "mt-2.5" },
    },
  },
};

/**
 * v2 toaster: 380px stack 20px off the corner (bottom right, bottom left in the
 * Studio: see `plugins/studio-toaster.ts`), collapsed behind the newest
 * toast until hovered (the `expand` default below is read as a prop default).
 * New toasts rise 16px into place instead of sliding in from a full toast
 * height below: that slide started off-screen, so a toast whose animation
 * had not run yet (background tab, throttled frame) sat cut off under the
 * bottom edge. A bottom stack rises above a save bar on the bottom edge (the
 * floating bar, a drawer's footer band): the bar sets how far it reaches
 * (`--dms-toaster-clearance`, see `toasterClearance.ts`), so a toast never
 * covers its buttons, and the stack drops back once the bar hides.
 *
 * reka-ui 2.11 writes its own `data-expanded` on each toast over Nuxt UI's
 * `true`/`false`, from its own hover and focus state, so Nuxt UI's collapsed
 * rules on the toast (`data-[expanded=false]`) never match. The viewport keeps
 * Nuxt UI's attribute, and `in-data-[expanded=false]` restates those rules from
 * it: a toast behind the front one takes the front one's height and hides its
 * content, and when it closes it fades out where it sits. Without that, it ran
 * the expanded exit, which moves it to its expanded slot, well above the
 * collapsed stack.
 */
const toasterTheme = {
  slots: {
    viewport: "w-[calc(100%-2.5rem)] sm:w-95",
    base: "in-data-[expanded=false]:data-[front=false]:h-(--front-height) in-data-[expanded=false]:data-[front=false]:*:opacity-0 data-[state=closed]:in-data-[expanded=false]:data-[front=false]:animate-[fade-out_200ms_ease-in-out]",
  },
  variants: {
    position: {
      "top-left": { viewport: "left-5" },
      "top-right": { viewport: "right-5" },
      "bottom-left": { viewport: "left-5" },
      "bottom-right": { viewport: "right-5" },
    },
  },
  compoundVariants: [
    {
      position: ["top-left", "top-center", "top-right"],
      class: {
        viewport: "top-5",
        base: "data-[state=open]:animate-none starting:-translate-y-4",
      },
    },
    {
      position: ["bottom-left", "bottom-center", "bottom-right"],
      class: {
        viewport:
          "bottom-[calc(var(--dms-toaster-clearance,0px)+1.25rem)] transition-[bottom] duration-200 ease-out motion-reduce:transition-none",
        base: "data-[state=open]:animate-none starting:translate-y-4",
      },
    },
  ],
  defaultVariants: {
    expand: false,
    position: "bottom-right",
  },
};

const alertTheme = {
  slots: {
    root: "rounded-lg px-3.5 py-3 gap-3",
    title: "text-md font-semibold",
    description: "text-md opacity-100",
    icon: "size-4.5",
  },
  variants: {
    title: {
      true: { description: "mt-0.5" },
    },
  },
  compoundVariants: [
    {
      variant: ["soft", "subtle", "outline"],
      class: { title: "text-highlighted", description: "text-muted" },
    },
    {
      color: "primary",
      variant: "solid",
      class: { root: "bg-(--dms-accent-fill) text-(--dms-accent-on-fill)" },
    },
  ],
  defaultVariants: {
    variant: "subtle",
  },
};

const avatarTheme = {
  variants: {
    color: {
      neutral: {
        root: "bg-(image:--dms-avatar-image)",
        fallback: "font-label font-bold text-(--dms-accent-on-fill)",
        icon: "text-(--dms-accent-on-fill)",
      },
    },
    size: {
      "3xs": { root: "text-3xs" },
      "2xs": { root: "text-3xs" },
      xs: { root: "text-3xs" },
      sm: { root: "text-2xs" },
      md: { root: "text-xs" },
      lg: { root: "text-md" },
      xl: { root: "text-sm" },
      "2xl": { root: "text-base" },
      "3xl": { root: "text-lg" },
    },
  },
};

const skeletonTheme = {
  base: "bg-(--dms-skeleton) rounded-sm",
};

const progressTheme = {
  slots: {
    base: "bg-accented",
    step: "text-xs",
  },
  variants: {
    color: {
      primary: { indicator: "bg-(--dms-accent-fill)" },
    },
    step: {
      active: { step: "text-primary font-semibold" },
    },
  },
  compoundVariants: [
    { orientation: "horizontal", size: "md", class: "h-1.5" },
    { orientation: "horizontal", size: "lg", class: "h-2" },
    { orientation: "vertical", size: "md", class: "w-1.5" },
    { orientation: "vertical", size: "lg", class: "w-2" },
  ],
};

const accordionTheme = {
  slots: {
    trigger: "text-md font-semibold text-highlighted py-3",
    body: "text-md text-muted pb-3",
    trailingIcon: "size-4 text-dimmed",
  },
};

/** Surface and feedback primitive themes, spread into `ui` of the app config. */
export const surfacesTheme = {
  card: CARD_UI,
  dropdownMenu: menuTheme,
  contextMenu: menuTheme,
  popover: popoverTheme,
  tooltip: tooltipTheme,
  modal: modalTheme,
  slideover: slideoverTheme,
  drawer: drawerTheme,
  toast: toastTheme,
  toaster: toasterTheme,
  alert: alertTheme,
  avatar: avatarTheme,
  skeleton: skeletonTheme,
  progress: progressTheme,
  accordion: accordionTheme,
};
