import { ComponentBuilder } from "../component";
import { z } from "zod";
import { type BlockOptionsFor, RegisterBlockType, ui } from "./block-registry";
import { type BlockItemsSource, blockItemsSourceOptions } from "./display";
import { toneEnum } from "./internal/display";
import { TONES, type Tone, ICON_TONES, type IconTone } from "./types/tone";
import { blockTextSchema } from "./internal/composed-text";
import type { BaseComponentProps } from "./types";
import type { BlockText } from "./types/composed-text";
import type { CategoryInfo } from "../page/types";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";

/** One navigation card. */
export interface NavCardItem {
  /** Stable key; the target is used without one. */
  id?: string;
  /**
   * `$`-prefixed for an i18n key, or a `ComposedText`, like every text of
   * the card.
   */
  title: BlockText;
  description?: BlockText;
  icon: string;
  /** Defaults to `primary`. */
  iconTone?: IconTone;
  /**
   * Route, `#anchor` or URL. Takes the page URL tokens (`{{params.X}}`,
   * `{{query.X}}`).
   */
  to: string;
  /** Live state of the target, in mono at the bottom ("3 unread"). */
  state?: BlockText;
  /** Tone of the state line (`neutral` = dimmed). */
  stateTone?: Tone;
  /** Small uppercase tag after the title (the module a page comes from). */
  tag?: BlockText;
  /** Mono readout lines under the description. */
  readout?: BlockText[];
  /**
   * Short text in the card's top corner, such as a count ("3") or a label
   * ("New"). A card of a `category` carries its page's navigation badge here.
   */
  badge?: string;
  /** Tone of the badge (`neutral` by default). */
  badgeTone?: Tone;
}

/** The options `NavCardGrid` takes. */
export interface NavCardGridProps extends BaseComponentProps, BlockItemsSource {
  /** Cards shown when neither a data source nor a category is set, in order. */
  items?: NavCardItem[];
  /**
   * Full id of a category: a card per page of it the viewer can open, in
   * menu order, each with its navigation badge — in place of `items` and
   * `fetchUrl`. Set through the `category` option.
   */
  categoryId?: string;
  /** Columns on wide screens (1–4); fewer on narrow ones. */
  columns?: number;
  /** Section title above the grid. */
  title?: string;
  /** Line under the section title. A `$`-prefixed i18n key is translated. */
  description?: string;
}

const NAV_CARD_GRID_COMPONENT_NAME = "dms-nav-card-grid-block";
const NAV_CARD_GRID_ICON = "i-ph-cards";
const NAV_CARD_GRID_DEFAULT_COLUMNS = 3;

/** What `NavCardGrid` takes: its options, the category being given whole. */
export interface NavCardGridOptions extends Omit<
  NavCardGridProps,
  "categoryId"
> {
  /**
   * The category whose pages the cards stand for: a card per page the viewer
   * can open, with the badge its navigation entry shows. A settings overview
   * lists its sections this way, a module's home its pages. A viewer who can
   * open none of them gets no grid at all, title included, unless `empty`
   * says what to show instead.
   */
  category?: CategoryInfo;
}

/**
 * NavCardGrid — a grid of navigation cards: icon, title, description, and
 * optionally the target's live state, a tag or a mono readout.
 *
 * The cards are items of one block rather than blocks of their own: a grid of
 * nav cards is one list (a settings overview, a module home), configured in
 * one place, reflowed as one grid, and — with `fetchUrl` — fed by one route
 * that computes every card's state. A single card is a one-item grid.
 *
 * @example
 * ```typescript
 * NavCardGrid({
 *   title: "Workspace",
 *   items: [
 *     { icon: "i-ph-users", title: "Members", to: "/settings/workspace/members",
 *       state: "8 of 10 seats" },
 *   ],
 * })
 * ```
 *
 * @docsApi
 */
export function NavCardGrid(
  options?: NavCardGridOptions,
): ComponentBuilder<NavCardGridProps> {
  const { category, ...rest } = options ?? {};
  const props: NavCardGridProps = {
    columns: NAV_CARD_GRID_DEFAULT_COLUMNS,
    ...rest,
  };
  if (category) props.categoryId = category.fullId;
  return attachRealtimeTopicsHook(
    new ComponentBuilder<NavCardGridProps>(NAV_CARD_GRID_COMPONENT_NAME)
      .options(props)
      .meta({
        name: options?.title || "Navigation cards",
        icon: NAV_CARD_GRID_ICON,
      }),
    rest.realtimeTopic,
  );
}

const NavCardItemSchema = z.object({
  id: ui(z.string().optional(), { label: "Key", advanced: true }),
  title: ui(blockTextSchema(), { label: "Title", widget: "text" }),
  description: ui(blockTextSchema().optional(), {
    label: "Description",
    widget: "textarea",
  }),
  icon: ui(z.string(), { label: "Icon", widget: "icon" }),
  iconTone: ui(toneEnum(ICON_TONES).optional(), {
    label: "Icon tone",
    widget: "select",
  }),
  to: ui(z.string().describe("The page it opens, or a web address."), {
    label: "Link",
    widget: "url",
  }),
  state: ui(blockTextSchema().optional(), { label: "State", widget: "text" }),
  stateTone: ui(toneEnum(TONES).optional(), {
    label: "State tone",
    widget: "select",
  }),
  tag: ui(blockTextSchema().optional(), { label: "Tag", widget: "text" }),
  readout: ui(z.array(blockTextSchema()).optional(), {
    label: "Readout lines",
  }),
  badge: ui(
    z
      .string()
      .optional()
      .describe("Short text in the card's top corner, such as a count."),
    { label: "Badge", widget: "text" },
  ),
  badgeTone: ui(toneEnum(TONES).optional(), {
    label: "Badge tone",
    widget: "select",
  }),
}) satisfies BlockOptionsFor<NavCardItem>;

/** The options `NavCardGrid` accepts. */
export const NavCardGridSchema = z.object({
  title: ui(z.string().optional().describe("Heading above the cards."), {
    label: "Title",
    group: "content",
  }),
  description: ui(z.string().optional().describe("Line under the heading."), {
    label: "Description",
    group: "content",
    widget: "textarea",
  }),
  items: ui(
    z.array(NavCardItemSchema).optional().describe("The cards, in order."),
    { label: "Cards", group: "content" },
  ),
  columns: ui(
    z
      .number()
      .int()
      .min(1)
      .max(4)
      .default(NAV_CARD_GRID_DEFAULT_COLUMNS)
      .describe("How many columns on a wide screen."),
    { label: "Columns", group: "layout", widget: "number", min: 1, max: 4 },
  ),
  categoryId: ui(
    z
      .string()
      .optional()
      .describe(
        "Full id of a category: a card per page of it the viewer can open, instead of the cards above.",
      ),
    { label: "Pages of category", group: "content", advanced: true },
  ),
  ...blockItemsSourceOptions(),
}) satisfies BlockOptionsFor<NavCardGridProps>;

RegisterBlockType({
  type: "NavCardGrid",
  componentName: NAV_CARD_GRID_COMPONENT_NAME,
  schema: NavCardGridSchema,
  meta: {
    name: "Navigation cards",
    icon: NAV_CARD_GRID_ICON,
    description: "Grid of cards linking to other pages, with their state.",
    group: "content",
    level: "organism",
    madeOf: ["card", "badge", "status"],
  },
  sample: {
    label: "Cards",
    options: {
      title: "Settings",
      description: "Everything that shapes your workspace",
      columns: 2,
      items: [
        {
          title: "Billing",
          description: "Plan, invoices and payment methods",
          icon: "i-ph-credit-card",
          iconTone: "primary",
          to: "#",
          tag: "Payments",
          readout: ["Business plan", "Next invoice 1 Jan"],
          state: "Past due",
          stateTone: "error",
          badge: "1",
          badgeTone: "error",
        },
        {
          title: "Team",
          description: "Members and roles",
          icon: "i-ph-users",
          iconTone: "info",
          to: "#",
          state: "8 of 10 seats",
          stateTone: "neutral",
        },
        {
          title: "Security",
          description: "Sign-in and two-factor",
          icon: "i-ph-shield-check",
          iconTone: "success",
          to: "#",
          state: "Two-factor enabled",
          stateTone: "success",
          badge: "New",
          badgeTone: "success",
        },
        {
          title: "Webhooks",
          description: "Webhooks and API keys",
          icon: "i-ph-plugs-connected",
          iconTone: "warning",
          to: "#",
          tag: "Developers",
          state: "1 webhook disabled",
          stateTone: "warning",
          badge: "3",
        },
      ],
    },
    variants: [
      {
        id: "empty",
        label: "Empty",
        options: {
          title: "Settings",
          description: "Everything that shapes your workspace",
          columns: 2,
          items: [],
          empty: {
            title: "No section to open",
            description: "Sections you can open appear here.",
          },
        },
      },
    ],
  },
});
