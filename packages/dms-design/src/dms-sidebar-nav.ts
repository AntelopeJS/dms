import type { ChoiceFormulas, ChoiceVariables } from "./choices";
import type { SETTING_CHOICES } from "./components";

/**
 * The colour scheme of the sidebar: each variable follows the page's value
 * until a design system declares a token of it, so the sidebar draws the
 * page's colours by default.
 */
export const SIDEBAR_SCHEME = {
  "--dms-sidebar-bg": "var(--dms-bg-sidebar)",
  "--dms-sidebar-surface": "var(--ui-bg)",
  "--dms-sidebar-field": "var(--dms-bg-field)",
  "--dms-sidebar-text-highlighted": "var(--ui-text-highlighted)",
  "--dms-sidebar-text": "var(--ui-text)",
  "--dms-sidebar-text-toned": "var(--ui-text-toned)",
  "--dms-sidebar-text-muted": "var(--ui-text-muted)",
  "--dms-sidebar-text-dimmed": "var(--ui-text-dimmed)",
  "--dms-sidebar-border": "var(--ui-border)",
  "--dms-sidebar-hover": "var(--ui-bg-elevated)",
  "--dms-sidebar-active": "var(--ui-primary)",
  "--dms-sidebar-active-fill": "var(--dms-accent-fill)",
  "--dms-sidebar-on-active": "var(--ui-on-primary)",
} as const satisfies Readonly<Record<string, string>>;

/** What each variable of the sidebar's scheme colours inside the sidebar. */
export const SIDEBAR_DESCRIPTIONS = {
  "--dms-sidebar-bg": "The background of the sidebar.",
  "--dms-sidebar-surface":
    "The background of the chips and outline buttons inside the sidebar, such as its search shortcut and its New section button.",
  "--dms-sidebar-field":
    "The background of the fields inside the sidebar, such as its search.",
  "--dms-sidebar-text-highlighted":
    "The strongest text inside the sidebar: the name of the project.",
  "--dms-sidebar-text": "The text of the items inside the sidebar.",
  "--dms-sidebar-text-toned": "The toned text inside the sidebar.",
  "--dms-sidebar-text-muted":
    "The muted text inside the sidebar: the headings of its groups.",
  "--dms-sidebar-text-dimmed":
    "The dimmed text inside the sidebar: placeholders and hints.",
  "--dms-sidebar-border": "The borders and dividers inside the sidebar.",
  "--dms-sidebar-hover":
    "The background of an item of the sidebar under the pointer.",
  "--dms-sidebar-active":
    "The text and icon of the active item of the sidebar in the tinted and outline styles, and its tint and outline.",
  "--dms-sidebar-active-fill":
    "The fill of the active item of the sidebar in the solid style.",
  "--dms-sidebar-on-active":
    "Text and icons on the fill of the active item of the sidebar.",
} as const satisfies Readonly<Record<string, string>>;

interface ActiveColours {
  readonly active: string;
  readonly fill: string;
  readonly ink: string;
  readonly highlighted: string;
  readonly hover: string;
}

type ActiveStyleName = (typeof SETTING_CHOICES.active)[number];

type ActiveFill = (colours: ActiveColours) => string;

const tint = (colour: string, percent: number): string =>
  `color-mix(in srgb, ${colour} ${percent}%, transparent)`;

const NONE = () => "transparent";

const TINTED_MENU = {
  bg: ({ active }) => tint(active, 10),
  "bg-hover": ({ active }) => tint(active, 15),
  text: ({ active }) => active,
  border: NONE,
} as const satisfies Readonly<Record<string, ActiveFill>>;

const SOLID_MENU = {
  bg: ({ fill }) => fill,
  "bg-hover": ({ fill }) => fill,
  text: ({ ink }) => ink,
  border: NONE,
} as const satisfies Readonly<Record<keyof typeof TINTED_MENU, ActiveFill>>;

const OUTLINE_MENU = {
  bg: NONE,
  "bg-hover": ({ active }) => tint(active, 10),
  text: ({ active }) => active,
  border: ({ active }) => active,
} as const satisfies Readonly<Record<keyof typeof TINTED_MENU, ActiveFill>>;

const TINTED_BAR = {
  bg: NONE,
  "bg-hover": ({ hover }) => hover,
  text: ({ highlighted }) => highlighted,
  icon: ({ active }) => active,
  underline: ({ active }) => active,
  border: NONE,
} as const satisfies Readonly<Record<string, ActiveFill>>;

const SOLID_BAR = {
  bg: ({ fill }) => fill,
  "bg-hover": ({ fill }) => fill,
  text: ({ ink }) => ink,
  icon: ({ ink }) => ink,
  underline: NONE,
  border: NONE,
} as const satisfies Readonly<Record<keyof typeof TINTED_BAR, ActiveFill>>;

const OUTLINE_BAR = {
  bg: NONE,
  "bg-hover": ({ hover }) => hover,
  text: ({ active }) => active,
  icon: ({ active }) => active,
  underline: NONE,
  border: ({ active }) => active,
} as const satisfies Readonly<Record<keyof typeof TINTED_BAR, ActiveFill>>;

const PAGE_COLOURS = {
  active: "var(--ui-primary)",
  fill: "var(--dms-accent-fill)",
  ink: "var(--ui-on-primary)",
  highlighted: "var(--ui-text-highlighted)",
  hover: "var(--ui-bg-elevated)",
} as const satisfies ActiveColours;

const SIDEBAR_COLOURS = {
  active: "var(--dms-sidebar-active)",
  fill: "var(--dms-sidebar-active-fill)",
  ink: "var(--dms-sidebar-on-active)",
  highlighted: "var(--dms-sidebar-text-highlighted)",
  hover: "var(--dms-sidebar-hover)",
} as const satisfies ActiveColours;

const MENU_STYLES = {
  tinted: TINTED_MENU,
  solid: SOLID_MENU,
  outline: OUTLINE_MENU,
} as const satisfies Readonly<
  Record<ActiveStyleName, Readonly<Record<string, ActiveFill>>>
>;

const BAR_STYLES = {
  tinted: TINTED_BAR,
  solid: SOLID_BAR,
  outline: OUTLINE_BAR,
} as const satisfies Readonly<
  Record<ActiveStyleName, Readonly<Record<string, ActiveFill>>>
>;

/**
 * The places the active item draws in. A context names its variables by a
 * prefix, the colours it reads and, for each style, the parts it fills: the
 * menu fills a background, its hover, a text and a border, and the bar adds
 * an icon and an underline.
 */
const ACTIVE_CONTEXTS = [
  {
    prefix: "--dms-nav-active",
    colours: PAGE_COLOURS,
    styles: MENU_STYLES,
  },
  {
    prefix: "--dms-sidebar-nav-active",
    colours: SIDEBAR_COLOURS,
    styles: MENU_STYLES,
  },
  {
    prefix: "--dms-nav-bar-active",
    colours: PAGE_COLOURS,
    styles: BAR_STYLES,
  },
] as const;

function navActive(style: ActiveStyleName): ChoiceVariables {
  const variables = new Map<string, string>();
  for (const { prefix, colours, styles } of ACTIVE_CONTEXTS) {
    for (const [part, fill] of Object.entries<ActiveFill>(styles[style])) {
      variables.set(`${prefix}-${part}`, fill(colours));
    }
  }
  return Object.fromEntries(variables);
}

/**
 * The variables of the sidebar's layout and of the active menu item's style.
 * The first value of each is today's look: a panel flush with the window, an
 * active item tinted in the accent.
 */
export const CHOICE_FORMULAS: ChoiceFormulas = {
  sidebar: {
    layout: {
      flush: {
        "--dms-sidebar-inset": "0px",
        "--dms-sidebar-radius": "0px",
        "--dms-sidebar-frame": "0px",
      },
      floating: {
        "--dms-sidebar-inset": "calc(var(--spacing, 0.25rem) * 2)",
        "--dms-sidebar-radius": "var(--radius-lg)",
        "--dms-sidebar-frame": "var(--border-width-thin)",
      },
    },
  },
  nav: {
    active: {
      tinted: navActive("tinted"),
      solid: navActive("solid"),
      outline: navActive("outline"),
    },
  },
};
