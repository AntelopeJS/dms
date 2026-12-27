import { ComponentBuilder } from "../component";
import { z } from "zod";
import {
  type BlockOptionsFor,
  type BlockSample,
  RegisterBlockType,
  ui,
} from "./block-registry";
import { placeholderSample } from "./internal/placeholder-samples";
import type { BaseComponentProps } from "./types/base-component-props";
import type { EnumOption } from "./types/enum-option";
import { Color } from "./types/color";
import { AxeOrientation } from "./types/orientation";
import { Size } from "./types/size";
import { blockRealtimeTopicOption } from "./display";
import { attachRealtimeTopicsHook } from "./internal/realtime-topics";
import { blockTextSchema } from "./internal/composed-text";
import type { BlockText } from "./types/composed-text";

export namespace TabEvents {
  /**
   * Sent when another tab opens, with `{ previousTab, currentTab }`: the
   * positions of the two tabs, from 0.
   */
  export const TAB_CHANGE = "DmsComponent.Tab.Change";
}

export enum TabVariant {
  pill = "pill",
  link = "link",
}

/** A badge after the label of a tab. */
export interface BadgeProps {
  /** A `$`-prefixed i18n key is translated. */
  label?: string | number;
  color?: string;
  variant?: "solid" | "outline" | "soft" | "subtle";
  size?: EnumOption<Size>;
}

export interface TabItem {
  /**
   * A `$`-prefixed i18n key is translated. An empty label reads "Tab 1", by
   * position.
   */
  label: string;
  /**
   * The tab's id: the slot its children render into, and the name the URL
   * gives it under `persistState` (`?tab=<slot>`). A tab shows one child: when
   * two name the same slot, only the last one shows, so put them in a `VStack`.
   */
  slot: string;
  /** Drawn before the label. It wins over `avatar`. */
  icon?: string;
  /**
   * A count or a short word after the label ("Beta"). A text is a
   * `BlockText`: a `$`-prefixed i18n key or a `ComposedText` is written in
   * the reader's language, like the `label` of a `BadgeProps`.
   */
  badge?: BlockText | number | BadgeProps;
  /** The tab shows, but a click does not open it. */
  disabled?: boolean;
  /** Letter that opens the tab when pressed with Shift. */
  shortcut?: string;
  /** Picture drawn before the label when there is no `icon`. */
  avatar?: {
    src?: string;
    alt?: string;
    size?: EnumOption<Size>;
  };
}

/** The options `Tab` takes. */
export interface TabProps extends BaseComponentProps {
  /**
   * In display order. The first tab is open at first, unless the URL names
   * another (see `persistState`).
   */
  items: TabItem[];
  /** Defaults to `neutral`. */
  color?: EnumOption<Color>;
  /** Defaults to `medium`. */
  size?: EnumOption<Size>;
  /** Defaults to `pill`. */
  variant?: EnumOption<TabVariant>;
  /**
   * Defaults to `horizontal`. A `vertical` list sits beside the content, and
   * above it on a narrow screen.
   */
  orientation?: EnumOption<AxeOrientation>;
  /**
   * Discards the content of a tab when another opens, once the user confirms
   * leaving unsaved changes. Defaults to `true`; `false` keeps the content of
   * every tab.
   */
  unmountOnHide?: boolean;
  /**
   * Keeps the open tab in the page URL, under `stateKey` (`?tab=<slot>`), so
   * a link or a reload opens it. The first tab writes nothing. A URL may
   * also name a tab by its index (`?tab=2`), as it did before.
   */
  persistState?: boolean;
  /** The query parameter of `persistState`. Defaults to `tab`. */
  stateKey?: string;
  /**
   * A module route answering `{ [slot]: string | number }` in one request:
   * the badge of each tab it names (a count of a record's related rows),
   * replacing its static `badge`. Fetched again when one of the tab set's
   * `watchActions` fires, or when the page asks its blocks to refresh (see
   * `BlockFunctions.REFRESH_PAGE`). Shown like a table view's tab counts.
   *
   * It may name the record of the page: `{{params.X}}` is filled with the
   * route parameter `X` of the page URL (`/api/customers/{{params.id}}/counts`
   * on a detail page), `{{query.X}}` with its query parameter `X`. Nothing is
   * requested while a token has no value: the static badges show.
   */
  badgesUrl?: string;
  /**
   * Topics whose events make the tab set read `badgesUrl` again, as in
   * `BlockItemsSource.realtimeTopic`.
   */
  realtimeTopic?: string | string[];
  /**
   * A horizontal `pill` list as wide as its tabs instead of the full width
   * of its column: a switch of a few short tabs above a card ("Activity ·
   * Logins"). A `link` list already sizes its tabs to their labels.
   * Optional. Defaults to `false`.
   */
  fit?: boolean;
}

const TAB_COMPONENT_NAME = "dms-tab-block";

/**
 * `options` is optional because a page is written as it is built: the editor
 * places a block before anything is configured, and writes that as the bare
 * call `Tab()`. A page under construction has to compile — it is typechecked
 * on every edit — so a block with nothing set yet has to be a legal call.
 *
 * @docsApi
 */
export const Tab = (options?: TabProps): ComponentBuilder<TabProps> => {
  return attachRealtimeTopicsHook(
    new ComponentBuilder<TabProps>(TAB_COMPONENT_NAME)
      .options(options && { ...options })
      .meta({
        name: "Tabs",
        icon: "i-ph-tabs",
      }),
    options?.realtimeTopic,
  );
};

const BadgeSchema = z.object({
  label: z.union([z.string(), z.number()]).optional(),
  color: ui(z.string().optional(), { widget: "color" }),
  variant: z.enum(["solid", "outline", "soft", "subtle"]).optional(),
  size: z.nativeEnum(Size).optional(),
}) satisfies BlockOptionsFor<BadgeProps>;

const TabItemSchema = z.object({
  label: ui(z.string().describe("Tab label."), { label: "Label" }),
  slot: ui(z.string().describe("Slot id the tab renders its children into."), {
    label: "Slot",
  }),
  icon: ui(z.string().optional(), { widget: "icon" }),
  badge: z.union([blockTextSchema(), z.number(), BadgeSchema]).optional(),
  disabled: ui(z.boolean().optional(), { widget: "switch" }),
  shortcut: z.string().optional(),
  avatar: z
    .object({
      src: z.string().optional(),
      alt: z.string().optional(),
      size: z.nativeEnum(Size).optional(),
    })
    .optional(),
}) satisfies BlockOptionsFor<TabItem>;

/** The options `Tab` accepts. */
export const TabSchema = z.object({
  badgesUrl: ui(
    z
      .string()
      .optional()
      .describe("Route answering the badge of each tab, by slot."),
    { label: "Badges from", group: "data", widget: "url", advanced: true },
  ),
  realtimeTopic: blockRealtimeTopicOption(),
  items: ui(z.array(TabItemSchema).describe("The tabs, in display order."), {
    label: "Tabs",
    group: "content",
  }),
  color: ui(
    z
      .nativeEnum(Color)
      .optional()
      .describe("Colour of the open tab; neutral when left out."),
    {
      label: "Colour",
      group: "appearance",
      widget: "select",
    },
  ),
  size: ui(
    z
      .nativeEnum(Size)
      .optional()
      .describe("How large the tabs are; medium when left out."),
    {
      label: "Size",
      group: "appearance",
      widget: "segmented",
    },
  ),
  variant: ui(
    z
      .nativeEnum(TabVariant)
      .optional()
      .describe(
        "Pill, the default, or link, which sizes each tab to its label.",
      ),
    {
      label: "Variant",
      group: "appearance",
      widget: "segmented",
    },
  ),
  orientation: ui(
    z
      .nativeEnum(AxeOrientation)
      .optional()
      .describe(
        "Horizontal, the default, or vertical, with the tabs beside their content.",
      ),
    {
      label: "Orientation",
      group: "layout",
      widget: "segmented",
    },
  ),
  fit: ui(
    z.boolean().optional().describe("Each tab only as wide as its label."),
    { label: "Fit the tabs", group: "layout", widget: "switch" },
  ),
  unmountOnHide: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Discards the content of a tab when another opens; on when left out.",
      ),
    {
      label: "Unmount hidden tabs",
      group: "behavior",
      widget: "switch",
    },
  ),
  persistState: ui(
    z
      .boolean()
      .optional()
      .describe(
        "Keeps the open tab in the page address, so a link or a reload opens it.",
      ),
    { label: "Remember the open tab", group: "behavior", widget: "switch" },
  ),
  stateKey: ui(
    z
      .string()
      .optional()
      .describe(
        "Name of the parameter that holds the open tab in the page address; `tab` when left out.",
      ),
    {
      label: "State key",
      group: "behavior",
    },
  ),
}) satisfies BlockOptionsFor<TabProps>;

const TAB_SAMPLE_BODY: BlockSample = {
  options: {
    items: [
      { label: "Overview", slot: "overview", icon: "i-ph-squares-four" },
      { label: "Activity", slot: "activity", badge: 12 },
      { label: "Labs", slot: "labs", badge: "Beta" },
      { label: "Archive", slot: "archive", disabled: true },
    ],
  },
  children: [
    {
      ...placeholderSample("Overview panel", { height: "96px" }),
      slot: "overview",
    },
    {
      ...placeholderSample("Activity panel", { height: "96px" }),
      slot: "activity",
    },
    { ...placeholderSample("Labs panel", { height: "96px" }), slot: "labs" },
  ],
};

RegisterBlockType({
  type: "Tab",
  componentName: TAB_COMPONENT_NAME,
  schema: TabSchema,
  container: true,
  dynamicSlots: { optionPath: "items", idKey: "slot", labelKey: "label" },
  meta: {
    name: "Tabs",
    icon: "i-ph-tabs",
    description: "Tabbed container; each tab renders its own slot.",
    group: "layout",
    level: "molecule",
    madeOf: ["tabs"],
  },
  sample: {
    ...TAB_SAMPLE_BODY,
    options: { ...TAB_SAMPLE_BODY.options, variant: "pill" },
    label: "Pill",
    variants: [
      {
        ...TAB_SAMPLE_BODY,
        id: "link",
        label: "Link",
        options: { ...TAB_SAMPLE_BODY.options, variant: "link" },
      },
      {
        ...TAB_SAMPLE_BODY,
        id: "vertical",
        label: "Vertical",
        options: { ...TAB_SAMPLE_BODY.options, orientation: "vertical" },
      },
    ],
  },
});
