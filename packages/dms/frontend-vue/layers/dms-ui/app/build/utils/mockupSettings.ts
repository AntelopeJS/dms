import type { SiteLayoutTree } from "#dms-core/app/types/page";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import type { PreviewChildNode } from "./blockPreview";
import { isJsonWritableObject, type JsonWritableObject } from "./json";
import type { MockupPageState } from "./mockup";
import { isOptionalString, isRecord } from "./recordGuards";
import { SETTINGS_ROOT_ID } from "./settingsGroups";

/** An entry of the dashboard's menu: a category, or a page it opens. */
export interface MockupMenuNode {
  id: string;
  fullId: string;
  fullSlug: string;
  /** As registered, an i18n key (`$…`) included. */
  displayName: string;
  description?: string;
  icon?: string;
  /** Set on a page; a category has none. */
  layoutUrl?: string;
  children: Record<string, MockupMenuNode>;
  /** The ids of `children` in the order the menu lists them. */
  childrenOrders: string[];
}

/** A component of a registered page, with the placement its page gives it. */
export interface MockupRegisteredBlock {
  /** The component's key in the page, or its id under another component. */
  id: string;
  componentName: string;
  options?: JsonWritableObject;
  slot?: string;
  colSpan?: number;
  children?: MockupRegisteredBlock[];
}

/** A page the project registers, as the real dashboard serves it. */
export interface MockupRegisteredPage {
  /** The page's full id, such as `settings.workspace.billing`. */
  id: string;
  /** As registered, an i18n key (`$…`) included. */
  title: string;
  icon?: string;
  description?: string;
  category?: string;
  order?: number;
  /** The path its block routes are served under, `/dms/pages/<slug>`. */
  api: string;
  components: MockupRegisteredBlock[];
}

/** The dashboard's real settings: the menu under the settings root, and the page each of its entries opens. */
export interface MockupSettings {
  menu: MockupMenuNode;
  pages: MockupRegisteredPage[];
}

/**
 * The id of the page that draws the real settings root, the overview. It is
 * neither a spec page's id nor a registered page's full id, so it collides
 * with neither: the registered `settings` page it draws has a plain id a spec
 * page may take.
 */
export const SETTINGS_ROOT_PAGE_ID = "~settings";

function isMenuNode(value: unknown): value is MockupMenuNode {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.fullId) &&
    isString(value.fullSlug) &&
    isString(value.displayName) &&
    isOptionalString(value.description) &&
    isOptionalString(value.icon) &&
    isOptionalString(value.layoutUrl) &&
    isRecord(value.children) &&
    Object.values(value.children).every(isMenuNode) &&
    Array.isArray(value.childrenOrders) &&
    value.childrenOrders.every(isString)
  );
}

function isRegisteredBlock(value: unknown): value is MockupRegisteredBlock {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.componentName) &&
    (value.options === undefined || isJsonWritableObject(value.options)) &&
    isOptionalString(value.slot) &&
    (value.colSpan === undefined || isNumber(value.colSpan)) &&
    (value.children === undefined ||
      (Array.isArray(value.children) &&
        value.children.every(isRegisteredBlock)))
  );
}

function isRegisteredPage(value: unknown): value is MockupRegisteredPage {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isOptionalString(value.icon) &&
    isOptionalString(value.description) &&
    isOptionalString(value.category) &&
    (value.order === undefined || isNumber(value.order)) &&
    isString(value.api) &&
    Array.isArray(value.components) &&
    value.components.every(isRegisteredBlock)
  );
}

/** Whether `value` is the real settings of a state: the menu and the pages, each read. */
export function isMockupSettings(value: unknown): value is MockupSettings {
  return (
    isRecord(value) &&
    isMenuNode(value.menu) &&
    Array.isArray(value.pages) &&
    value.pages.every(isRegisteredPage)
  );
}

/** The node the viewer draws for a real block: marked with the page that serves it, so it is drawn as that page draws it. */
function liveNodeOf(
  block: MockupRegisteredBlock,
  page: MockupRegisteredPage,
): PreviewChildNode {
  return {
    id: block.id,
    componentName: block.componentName,
    ...(block.options && { options: block.options }),
    ...(block.slot !== undefined && { slot: block.slot }),
    ...(block.colSpan !== undefined && { colSpan: block.colSpan }),
    ...(block.children && {
      children: block.children.map((child) => liveNodeOf(child, page)),
    }),
    live: { page: page.id, api: page.api, key: block.id },
  };
}

/**
 * The pages of the real settings as the viewer draws them: each as it is
 * served, in the settings layout, its blocks real. They are the viewer's own,
 * not the spec's: marked `generated`, so nothing on them is edited, commented
 * or listed, and kept out of the menu. The settings root's page is drawn under
 * {@link SETTINGS_ROOT_PAGE_ID}, every other under its full id.
 */
export function settingsPageStates(
  settings: MockupSettings | undefined,
): MockupPageState[] {
  return (settings?.pages ?? []).map((page): MockupPageState => ({
    id: page.id === SETTINGS_ROOT_ID ? SETTINGS_ROOT_PAGE_ID : page.id,
    title: page.title,
    place: { kind: "settings" },
    menu: false,
    generated: true,
    links: [],
    ...(page.icon !== undefined && { icon: page.icon }),
    ...(page.description !== undefined && { description: page.description }),
    layout: { type: "settings" },
    options: {},
    tree: page.components.map((block) => liveNodeOf(block, page)),
    paths: {},
  }));
}

/** The settings menu of a project that registers none: the root alone, which lists the spec's pages. */
const EMPTY_SETTINGS_MENU: MockupMenuNode = {
  id: SETTINGS_ROOT_ID,
  fullId: SETTINGS_ROOT_ID,
  fullSlug: "/settings",
  displayName: "$page.settings.title",
  children: {},
  childrenOrders: [],
};

/** A page of the spec filed directly under the settings root. */
export interface SpecSettingsEntry {
  id: string;
  title: string;
  icon?: string;
  description?: string;
}

/**
 * `menu` with a page for each of `entries` filed directly under the settings
 * root, after what the root lists, in order. The entry's `fullId` is the
 * spec page's id, the page the viewer opens; its key never meets a real
 * child's.
 */
export function settingsMenuWith(
  menu: MockupMenuNode | undefined,
  entries: readonly SpecSettingsEntry[],
): SiteLayoutTree {
  const root = menu ?? EMPTY_SETTINGS_MENU;
  const added = entries.map((entry): [string, MockupMenuNode] => {
    const key = `~${entry.id}`;
    return [
      key,
      {
        id: key,
        fullId: entry.id,
        fullSlug: `/settings/${entry.id}`,
        displayName: entry.title,
        ...(entry.description !== undefined && {
          description: entry.description,
        }),
        ...(entry.icon !== undefined && { icon: entry.icon }),
        layoutUrl: `/settings/${entry.id}`,
        children: {},
        childrenOrders: [],
      },
    ];
  });
  return {
    ...root,
    children: { ...root.children, ...Object.fromEntries(added) },
    childrenOrders: [...root.childrenOrders, ...added.map(([key]) => key)],
  };
}
