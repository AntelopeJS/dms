import { ComponentBuilder } from "../component";
import { z } from "zod";
import { type BlockOptionsFor, RegisterBlockType, ui } from "./block-registry";
import {
  blockActionsOption,
  blockCardOption,
  type BlockItemsSource,
  blockItemsSourceOptions,
  type BlockLinkAction,
} from "./display";
import { toneEnum } from "./internal/display";
import {
  blockTextSchema,
  composedTextParamSchema,
} from "./internal/composed-text";
import type { BaseComponentProps } from "./types";
import type { BlockText, ComposedTextParam } from "./types/composed-text";
import { type Tone, TONES } from "./types/tone";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";

/** One entry of an activity feed. */
export interface ActivityFeedItem {
  /** Stable key; the position is used without one. */
  id?: string;
  /** Icon of the entry's well, e.g. `i-ph-check-circle`. */
  icon?: string;
  /** Tone of the icon's well. Defaults to `neutral`. */
  tone?: Tone;
  /**
   * Title: a literal, a `$`-prefixed i18n key, or a `ComposedText` that
   * carries its own values.
   */
  title: BlockText;
  /** Details under the title, joined by "·"; each one like the title. */
  meta?: BlockText[];
  /**
   * A third line under the details, dimmed and mono, like the title: the
   * evidence behind the entry (`400 "Cart is empty" × 16`).
   */
  detail?: BlockText;
  /**
   * Values the `$`-prefixed title and details interpolate (`{device}`). A
   * typed value is formatted for the reader (`{ type: "count", value: 3 }`,
   * which also picks the plural form of the message; `{ type: "relative",
   * value: "2026-10-10T08:00:00Z" }`), as in a `ComposedText`. A string
   * written as a `$`-prefixed key is translated first, with the item's other
   * values: `{ device: "$…device", browser: "Chrome", os: "Windows" }`.
   */
  params?: Record<string, ComposedTextParam>;
  /** ISO date: files the entry under its day and gives its time. */
  date?: string;
  /** Trailing text, in place of the formatted time; a `BlockText`. */
  time?: BlockText;
  /** Accent dot after the time. */
  unread?: boolean;
  /**
   * Path the entry links to. Takes the page URL tokens (`{{params.X}}`,
   * `{{query.X}}`).
   */
  to?: string;
}

/**
 * What an `ActivityFeed`'s `fetchUrl` answers: its entries, newest first, and
 * optionally how many there are in all, shown beside the title.
 */
export interface ActivityFeedResponse {
  /** Newest first. */
  items: ActivityFeedItem[];
  /**
   * The count beside the title: every entry the source holds, more than
   * `items` when the route caps them. Replaces the `count` option.
   */
  count?: number;
}

/**
 * The options `ActivityFeed` takes. Its `fetchUrl` answers `{ items }`, newest
 * first, like every list block, and may add a `count`
 * (`ActivityFeedResponse`).
 */
export interface ActivityFeedProps
  extends BaseComponentProps, BlockItemsSource {
  /** Eyebrow title of the card head. */
  title?: string;
  /**
   * Count beside the title, as a mono chip. A `count` the route answers
   * replaces it. Shown with the card head only.
   */
  count?: number;
  /**
   * Soft badge in the card head, before the actions, like a `TopListCard`'s
   * period badge: the window the entries cover ("Last 24 h"). A `$` key, a
   * literal or a `ComposedText`. Shown with the card head only.
   */
  badge?: BlockText;
  /** Entries shown when no data source is set, newest first. */
  items?: ActivityFeedItem[];
  /**
   * Files the entries under day separators ("Today · Sep 29") with their time.
   * Off, each entry says how long ago it happened. Defaults to `true`.
   */
  groupByDay?: boolean;
  /** Shows at most this many entries; `skeletonCount` never exceeds it. */
  maxItems?: number;
  /**
   * Shows the first this many entries and, under them, a "Show N more"
   * button that unfolds the rest (up to `maxItems`) and folds them back:
   * the card stays short without hiding what it holds.
   */
  visibleItems?: number;
  /**
   * Entries wrap their title, details and detail line over as many lines as
   * they need, a long path breaking anywhere, instead of cutting each to one
   * line with an ellipsis. Defaults to `false`.
   */
  wrap?: boolean;
  /**
   * The card fills its grid cell instead of growing with its entries, which
   * scroll inside it under a fixed head: the cards beside it in the row set
   * the row's height. Once the cells stack, the list scrolls past a height
   * of its own. Defaults to `false`.
   */
  fillHeight?: boolean;
  /** Link buttons in the card head ("View all"). */
  actions?: BlockLinkAction[];
  /** Mono titles and details (paths, queries, request logs). */
  mono?: boolean;
  /** Card frame with a head. Defaults to `true`. */
  card?: boolean;
}

const ACTIVITY_FEED_COMPONENT_NAME = "dms-activity-feed-block";
const DEFAULT_ICON = "i-ph-pulse";

/**
 * ActivityFeed - a feed of events, grouped by day.
 *
 * Static entries or a data source; each entry has a tinted icon well, a title,
 * dimmed details and its time. Shows a skeleton while loading, an empty state
 * and a retry on error.
 *
 * @example
 * ```typescript
 * ActivityFeed({
 *   title: "Activity",
 *   fetchUrl: "/api/activity",
 *   maxItems: 8,
 *   actions: [{ label: "View all", to: "/audit" }],
 * })
 *
 * // Head: "NEEDS ATTENTION [4]  Last 24 h"; each entry a third mono line,
 * // wrapped rather than cut, three shown before "Show 1 more".
 * ActivityFeed({
 *   title: "Needs attention",
 *   badge: "Last 24 h",
 *   fetchUrl: "/api/attention", // { items: [{ …, detail }], count: 4 }
 *   groupByDay: false,
 *   wrap: true,
 *   visibleItems: 3,
 * })
 * ```
 *
 * @docsApi
 */
export function ActivityFeed(
  options?: ActivityFeedProps,
): ComponentBuilder<ActivityFeedProps> {
  return attachRealtimeTopicsHook(
    new ComponentBuilder<ActivityFeedProps>(ACTIVITY_FEED_COMPONENT_NAME)
      .options({ ...options })
      .meta({
        name: options?.title || "Activity feed",
        icon: DEFAULT_ICON,
      }),
    options?.realtimeTopic,
  );
}

const ActivityFeedItemSchema = z.object({
  id: z.string().optional(),
  icon: ui(z.string().optional(), { label: "Icon", widget: "icon" }),
  tone: ui(toneEnum(TONES).optional(), {
    label: "Tone",
    widget: "select",
  }),
  title: ui(blockTextSchema(), { label: "Title", widget: "text" }),
  meta: ui(z.array(blockTextSchema()).optional(), { label: "Details" }),
  detail: ui(blockTextSchema().optional(), {
    label: "Detail line",
    widget: "text",
  }),
  params: ui(z.record(z.string(), composedTextParamSchema()).optional(), {
    label: "Text values",
    widget: "json",
  }),
  date: ui(z.string().optional().describe("When the event happened."), {
    label: "Date",
  }),
  time: ui(blockTextSchema().optional(), {
    label: "Time text",
    widget: "text",
  }),
  unread: ui(z.boolean().optional(), { label: "Unread", widget: "switch" }),
  to: ui(z.string().optional(), { label: "Link", widget: "url" }),
}) satisfies BlockOptionsFor<ActivityFeedItem>;

/** The options `ActivityFeed` accepts. */
export const ActivityFeedSchema = z.object({
  title: ui(
    z.string().optional().describe("Small heading at the top of the card."),
    {
      label: "Title",
      group: "content",
    },
  ),
  items: ui(
    z
      .array(ActivityFeedItemSchema)
      .optional()
      .describe("Entries shown when no data source is set, newest first."),
    {
      label: "Static entries",
      group: "content",
      widget: "json",
    },
  ),
  count: ui(
    z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        "A number shown beside the title; a data source can replace it.",
      ),
    { label: "Count", group: "content", widget: "number", min: 0 },
  ),
  badge: ui(
    blockTextSchema()
      .optional()
      .describe(
        "A short tag at the top of the card, such as the period it covers.",
      ),
    { label: "Badge", group: "content", widget: "text" },
  ),
  groupByDay: ui(
    z
      .boolean()
      .optional()
      .describe("Day separators with times, rather than relative times."),
    {
      label: "Group by day",
      group: "appearance",
      widget: "switch",
      initial: true,
    },
  ),
  maxItems: ui(
    z
      .number()
      .int()
      .min(1)
      .optional()
      .describe("Shows at most this many entries; all of them when left out."),
    {
      label: "Maximum entries",
      group: "appearance",
      widget: "number",
      min: 1,
    },
  ),
  visibleItems: ui(
    z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        'Entries shown before a "Show N more" button unfolds the rest.',
      ),
    {
      label: "Entries before Show more",
      group: "appearance",
      widget: "number",
      min: 1,
    },
  ),
  wrap: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Entries wrap their texts rather than cutting them to one line.",
      ),
    { label: "Wrap entries", group: "appearance", widget: "switch" },
  ),
  fillHeight: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Takes the full height of its place, the entries scrolling inside, rather than growing with them.",
      ),
    { label: "Fill the cell", group: "appearance", widget: "switch" },
  ),
  actions: blockActionsOption(
    "Buttons at the top of the card, each opening a page.",
  ),
  ...blockItemsSourceOptions(),
  mono: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Writes titles and details in the fixed-width font, for paths and logs.",
      ),
    {
      label: "Mono text",
      group: "appearance",
      widget: "switch",
    },
  ),
  card: blockCardOption(true),
}) satisfies BlockOptionsFor<ActivityFeedProps>;

RegisterBlockType({
  type: "ActivityFeed",
  componentName: ACTIVITY_FEED_COMPONENT_NAME,
  schema: ActivityFeedSchema,
  meta: {
    name: "Activity feed",
    icon: DEFAULT_ICON,
    description: "Recent events, grouped by day, from a list or a source.",
    group: "data",
    level: "organism",
    madeOf: ["card", "badge", "button"],
  },
  sample: {
    label: "By day",
    options: {
      title: "Recent activity",
      card: true,
      count: 24,
      badge: "Last 48 h",
      actions: [{ label: "View all", to: "#", icon: "i-ph-arrow-right" }],
      visibleItems: 5,
      items: [
        {
          title: "Invoice 1042 paid",
          icon: "i-ph-check-circle",
          tone: "success",
          date: "2026-12-14T16:42:00.000Z",
          meta: ["Atelier Brun", "€1,240.00"],
          unread: true,
          to: "#",
        },
        {
          title: "New member joined the team",
          icon: "i-ph-user-plus",
          tone: "primary",
          date: "2026-12-14T14:05:00.000Z",
          meta: ["Camille Durand", "Editor"],
        },
        {
          title: "Payment failed for Acme",
          icon: "i-ph-warning",
          tone: "error",
          date: "2026-12-14T09:30:00.000Z",
          meta: ["Card ending 4242"],
          detail: 'card_declined "Insufficient funds" × 3',
          unread: true,
        },
        {
          title: "Export finished",
          icon: "i-ph-download-simple",
          tone: "info",
          date: "2026-12-13T17:20:00.000Z",
          meta: ["orders.csv", "2.4 MB"],
        },
        {
          title: "Webhook endpoint disabled",
          icon: "i-ph-plugs",
          tone: "warning",
          date: "2026-12-13T11:10:00.000Z",
          meta: ["Orders hook"],
          detail: "POST /hooks/orders 500 × 16",
        },
        {
          title: "API key rotated",
          icon: "i-ph-key",
          tone: "neutral",
          date: "2026-12-13T08:02:00.000Z",
          meta: ["Production"],
        },
      ],
    },
    variants: [
      {
        id: "flat",
        label: "Flat",
        options: {
          title: "Request log",
          card: true,
          groupByDay: false,
          mono: true,
          wrap: true,
          count: 3,
          badge: "Last 24 h",
          actions: [{ label: "Open log", to: "#" }],
          items: [
            {
              title: "POST /api/orders/7f3a9c1e/lines/refund-request/confirm",
              icon: "i-ph-warning",
              tone: "error",
              time: "2 min ago",
              meta: ["500", "1,864 ms"],
              detail: 'TypeError "Cannot read properties of undefined" × 16',
            },
            {
              title: "GET /api/customers",
              icon: "i-ph-check-circle",
              tone: "success",
              time: "9 min ago",
              meta: ["200", "84 ms"],
            },
            {
              title: "DELETE /api/sessions/current",
              icon: "i-ph-info",
              tone: "info",
              time: "1 h ago",
              meta: ["204", "31 ms"],
              unread: true,
            },
          ],
        },
      },
      {
        id: "empty",
        label: "Empty",
        options: {
          title: "Recent activity",
          card: true,
          items: [],
          empty: {
            title: "Nothing happened yet",
            description: "Events show up here as your team works.",
          },
        },
      },
    ],
  },
});
