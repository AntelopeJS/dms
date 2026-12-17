import type { ChoiceFormulas, ChoiceVariables } from "./choices";
import type { SETTING_CHOICES } from "./components";

/**
 * The colour scheme of the sidebar: each variable follows the page's value
 * until a design system declares a token of it, so the sidebar draws the
 * page's colours by default.
 */
export const SIDEBAR_SCHEME = {
  "--dms-sidebar-bg": "var(--dms-bg-sidebar)",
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
} as const satisfies Readonly<Record<string, string>>;

/** The text on the fill of the sidebar's active item: not a formula, since the compiler chooses its colour by contrast. */
export const SIDEBAR_ON_ACTIVE = "--dms-sidebar-on-active";

/** What each variable of the sidebar's scheme colours inside the sidebar. */
export const SIDEBAR_DESCRIPTIONS = {
  "--dms-sidebar-bg": "The background of the sidebar.",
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
  [SIDEBAR_ON_ACTIVE]:
    "Text and icons on the fill of the active item of the sidebar.",
} as const satisfies Readonly<Record<string, string>>;

interface ActiveColours {
  readonly active: string;
  readonly fill: string;
  readonly ink: string;
}

interface ActiveStyle {
  readonly bg: string;
  readonly bgHover: string;
  readonly text: string;
  readonly border: string;
}

const tint = (colour: string, percent: number): string =>
  `color-mix(in srgb, ${colour} ${percent}%, transparent)`;

const ACTIVE_STYLES = {
  tinted: ({ active }) => ({
    bg: tint(active, 10),
    bgHover: tint(active, 15),
    text: active,
    border: "transparent",
  }),
  solid: ({ fill, ink }) => ({
    bg: fill,
    bgHover: fill,
    text: ink,
    border: "transparent",
  }),
  outline: ({ active }) => ({
    bg: "transparent",
    bgHover: tint(active, 10),
    text: active,
    border: active,
  }),
} as const satisfies Readonly<
  Record<
    (typeof SETTING_CHOICES.active)[number],
    (colours: ActiveColours) => ActiveStyle
  >
>;

const ACTIVE_CONTEXTS = [
  {
    prefix: "--dms-nav-active",
    active: "var(--ui-primary)",
    fill: "var(--dms-accent-fill)",
    ink: "var(--ui-on-primary)",
  },
  {
    prefix: "--dms-sidebar-nav-active",
    active: "var(--dms-sidebar-active)",
    fill: "var(--dms-sidebar-active-fill)",
    ink: `var(${SIDEBAR_ON_ACTIVE})`,
  },
] as const;

function navActive(style: keyof typeof ACTIVE_STYLES): ChoiceVariables {
  const variables = new Map<string, string>();
  for (const { prefix, ...colours } of ACTIVE_CONTEXTS) {
    const { bg, bgHover, text, border } = ACTIVE_STYLES[style](colours);
    variables.set(`${prefix}-bg`, bg);
    variables.set(`${prefix}-bg-hover`, bgHover);
    variables.set(`${prefix}-text`, text);
    variables.set(`${prefix}-border`, border);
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
