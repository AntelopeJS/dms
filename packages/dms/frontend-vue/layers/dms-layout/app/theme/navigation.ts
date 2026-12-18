/**
 * v2 stepper. Horizontal is the onboarding `.au-steps` row: the label sits
 * beside its dot and a 28px hairline joins the steps (the container is
 * flattened so the separator follows the label). Vertical is the security
 * `.cs-step` list: dot column, 13px/600 title, 12.5px muted description.
 * States: done = accent fill (pass a check `icon`), current = accent ring on
 * the tint, upcoming = hairline. Sizes: `xs` is the dot style (no number),
 * `sm` the 22px onboarding dot, `md` the 24px setup dot, then 28 / 32px.
 */
const stepperTheme = {
  slots: {
    trigger:
      "border-thin border-accented bg-default font-label font-semibold text-muted transition-[background-color,border-color,box-shadow,color] duration-150",
    icon: "shrink-0",

    separator: "rounded-none group-data-[disabled]:opacity-100",
    title:
      "font-normal text-dimmed group-data-[state=completed]:text-muted group-data-[state=active]:font-semibold group-data-[state=active]:text-highlighted",
    description: "text-muted",
  },
  variants: {
    orientation: {
      horizontal: {
        root: "gap-5",

        header: "flex-wrap items-center gap-x-2.5 gap-y-3",
        item: "flex w-auto items-center gap-2 text-start whitespace-nowrap",
        container: "contents",
        separator: "static order-last h-px w-7 shrink-0",
        wrapper: "mt-0",
      },
      vertical: {
        root: "gap-5",
        header: "gap-4.5",
        item: "gap-3",
        separator: "start-[calc(50%-0.5px)] -bottom-3 w-px",
        title: "font-semibold text-highlighted",
      },
    },
    color: {
      primary: {
        trigger:
          "outline-(--dms-accent-tint-strong) group-data-[state=completed]:border-(--dms-accent-fill) group-data-[state=completed]:bg-(--dms-accent-fill) group-data-[state=completed]:text-(--dms-accent-on-fill) group-data-[state=active]:border-primary group-data-[state=active]:bg-(--dms-accent-tint) group-data-[state=active]:text-primary",
        separator:
          "bg-accented group-data-[state=completed]:bg-(--dms-accent-line)",
      },
      neutral: {
        trigger:
          "group-data-[state=completed]:border-inverted group-data-[state=completed]:text-inverted group-data-[state=active]:border-inverted group-data-[state=active]:bg-elevated group-data-[state=active]:text-highlighted",
        separator: "bg-accented group-data-[state=completed]:bg-inverted",
      },
    },
    size: {
      xs: {
        trigger: "size-2.5 text-[0px]",
        icon: "hidden",
        title: "text-xs",
        description: "text-xs",
      },
      sm: {
        trigger: "size-5.5 text-2xs",
        icon: "size-3",
        title: "text-xs",
        description: "text-xs",
      },
      md: {
        trigger: "size-6 text-2xs",
        icon: "size-3",
        title: "text-md",
        description: "text-xs",
      },
      lg: {
        trigger: "size-7 text-xs",
        icon: "size-3.5",
        title: "text-sm",
        description: "text-md",
      },
      xl: {
        trigger: "size-8 text-md",
        icon: "size-4",
        title: "text-sm",
        description: "text-sm",
      },
    },
  },
  compoundVariants: [
    {
      orientation: "horizontal",
      color: "primary",
      class: {
        trigger: "group-data-[state=active]:shadow-halo",
      },
    },
    {
      orientation: "horizontal",
      size: "xs",
      class: {
        trigger: "group-data-[state=active]:shadow-halo-sm",
      },
    },
    {
      orientation: "vertical",
      color: "primary",
      class: {
        trigger: "group-data-[state=active]:border-(--dms-accent-line)",
      },
    },
    { orientation: "horizontal", size: "xs", class: { wrapper: "mt-0" } },
    { orientation: "horizontal", size: "sm", class: { wrapper: "mt-0" } },
    { orientation: "horizontal", size: "md", class: { wrapper: "mt-0" } },
    { orientation: "horizontal", size: "lg", class: { wrapper: "mt-0" } },
    { orientation: "horizontal", size: "xl", class: { wrapper: "mt-0" } },

    {
      orientation: "vertical",
      size: "xs",
      class: {
        item: "gap-2.5",
        wrapper: "-mt-0.75",
        separator: "top-4 start-[calc(50%-0.5px)]",
      },
    },
    {
      orientation: "vertical",
      size: "sm",
      class: { item: "gap-3", wrapper: "mt-0.5", separator: "top-7" },
    },
    {
      orientation: "vertical",
      size: "md",
      class: { item: "gap-3", wrapper: "mt-0.75", separator: "top-7.5" },
    },
    {
      orientation: "vertical",
      size: "lg",
      class: { item: "gap-3", wrapper: "mt-1", separator: "top-8.5" },
    },
    {
      orientation: "vertical",
      size: "xl",
      class: { item: "gap-3.5", wrapper: "mt-1.5", separator: "top-9.5" },
    },
  ],
};

/**
 * v2 pager (`.pager`): ghost mono page numbers, the accent fill on the
 * current page, and first / prev / next / last as bordered card buttons.
 * Defaults are read as prop defaults (`defaultVariants`). Edge buttons use
 * the same UButton variant as the pages, so their card look is forced.
 */
const PAGER_EDGE =
  "bg-default! text-muted! ring! ring-inset! ring-accented! not-disabled:shadow-(--dms-control-shadow)! hover:bg-elevated! hover:text-highlighted! disabled:opacity-40!";

const paginationTheme = {
  slots: {
    list: "flex-wrap gap-1",
    item: "font-label font-medium tabular-nums not-data-[selected=true]:text-toned data-[selected=true]:font-semibold disabled:opacity-40",

    label: "min-w-5 text-[0.96em]",
    ellipsis:
      "w-5! min-w-5 px-0! justify-center text-dimmed! hover:bg-transparent!",
    first: PAGER_EDGE,
    prev: PAGER_EDGE,
    next: PAGER_EDGE,
    last: PAGER_EDGE,
  },
  defaultVariants: {
    color: "neutral",
    variant: "ghost",
    activeColor: "primary",
    activeVariant: "solid",
  },
};

/** v2 text link (`.au-link`, `.c-link`): accent, 550, underline on hover. */
const linkTheme = {
  base: "rounded-sm underline-offset-[3px] outline-(--dms-accent-tint-strong)",
  variants: {
    active: {
      true: "text-primary font-semibold",
      false: "text-primary font-semibold",
    },
  },
  compoundVariants: [
    {
      active: false,
      disabled: false,
      class: "hover:text-primary hover:underline",
    },
  ],
};

/**
 * Horizontal navigation menu (`.hnav`): 32px muted items on a hover tint.
 * The active item is semibold and reads the `--dms-nav-bar-active-*`
 * variables, which the design system's `nav.active` fills: by default ink
 * with an accent icon and a 2px accent underline on the bar's bottom edge,
 * never a filled pill. `variant="link"` is the record sub-navigation, a tab
 * strip that keeps the accent underline whatever the style: 40px items, the
 * underline on the hairline. Dropdown panels reuse the menu surface with rich
 * two-line items.
 */
export const NAVIGATION_MENU_HORIZONTAL_COMPOUNDS = [
  {
    orientation: "horizontal",
    class: {
      link: "h-8 gap-1.75 px-2.5 py-0 text-sm font-medium before:inset-0 before:rounded-lg",
      linkLeadingIcon: "size-4",
      linkTrailingIcon: "size-3 text-dimmed",
      viewport:
        "rounded-lg bg-(--dms-surface-popover) dms-surface-backdrop ring-accented shadow-(--dms-shadow-pop)",
      childList: "p-1",
      childLink: "items-start gap-2.5 p-2 before:rounded-sm",
      childLinkIcon: "mt-0.5 size-4 text-muted",
      childLinkLabel: "font-semibold text-highlighted",
      childLinkDescription: "text-xs/[1.35] text-muted",
    },
  },
  {
    orientation: "horizontal",
    variant: "pill",
    active: false,
    disabled: false,
    class: {
      link: "text-muted hover:text-highlighted hover:before:bg-elevated data-[state=open]:text-highlighted data-[state=open]:before:bg-elevated",
    },
  },
  {
    orientation: "horizontal",
    variant: "pill",
    active: true,
    class: {
      link: "font-semibold text-(--dms-nav-bar-active-text) before:bg-(--dms-nav-bar-active-bg) before:inset-ring before:inset-ring-(--dms-nav-bar-active-border) hover:before:bg-(--dms-nav-bar-active-bg-hover) after:absolute after:inset-x-2.5 after:-bottom-2.25 after:block after:h-0.5 after:rounded-t-xs after:rounded-b-none after:bg-(--dms-nav-bar-active-underline)",
      linkLeadingIcon:
        "text-(--dms-nav-bar-active-icon) group-data-[state=open]:text-(--dms-nav-bar-active-icon)",
    },
  },
  {
    orientation: "horizontal",
    variant: "link",
    active: true,
    class: {
      link: "font-semibold text-highlighted before:bg-transparent hover:before:bg-elevated after:absolute after:inset-x-2.5 after:-bottom-2.25 after:block after:h-0.5 after:rounded-t-xs after:rounded-b-none after:bg-primary",
      linkLeadingIcon: "text-primary group-data-[state=open]:text-primary",
    },
  },
  {
    orientation: "horizontal",
    variant: "link",
    class: {
      list: "gap-4.5",
      item: "py-0",
      link: "h-10 px-0.5 before:hidden",

      linkTrailingBadge:
        "h-4 rounded-sm bg-elevated px-1.25 font-label text-2xs text-dimmed ring-0",
    },
  },
  {
    orientation: "horizontal",
    variant: "link",
    active: true,
    class: {
      link: "after:inset-x-0 after:-bottom-px hover:before:bg-transparent",
    },
  },
];

/**
 * Persistent DMS sidebar: 60px collapsed floor, brand row at the sidebar
 * brand height, 10px gutters and the hairline over the footer on desktop.
 * The mobile menu never opens (DashboardSidebar pins `open` to false).
 */
const dashboardSidebarTheme = {
  slots: {
    root: "min-w-15",
    header: "h-(--dms-sidebar-brand-height) px-2.5",
    body: "no-scrollbar gap-3.5 px-2.5 pt-1 pb-3",
    footer:
      "flex-col items-stretch gap-1.5 px-2.5 pt-2 pb-2.5 lg:border-t-thin lg:border-default",
    toggle: "hidden",
  },
};

/**
 * Nuxt UI themes of the navigation primitives (DMS design v2, mockup
 * components/navigation.html, onboarding/*.html step indicator and
 * settings/security.html setup steps), spread into the app config `ui` key.
 * Each entry extends the Nuxt UI default theme: slot and variant classes are
 * appended and tailwind-merged over it, and compound variants run after the
 * defaults, so they win over them.
 *
 * Every class stays a literal string so Tailwind finds it when scanning.
 *
 * Navigation primitive themes, spread into `ui` of the app config.
 */
export const navigationTheme = {
  stepper: stepperTheme,
  pagination: paginationTheme,
  link: linkTheme,
  dashboardSidebar: dashboardSidebarTheme,
};
