import type {
  ChildSerialized,
  ComponentInfoSerialized,
} from "@antelopejs/interface-dms/component";
import { ResolveComponentSlots } from "@antelopejs/interface-dms/internal/component-slots";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { resolveCategoryInfo } from "@antelopejs/interface-dms/page/internal/category-resolution";
import { metadataOwner } from "@antelopejs/interface-dms/page/internal/metadata-owner";
import { pageMetadataByFullId } from "@antelopejs/interface-dms/page/internal/registry";
import { withTableViewPlacements } from "@antelopejs/interface-dms/page/internal/table-view-ids";
import { z } from "zod";
import { navigationTree } from "./page/state";
import type { SiteLayoutTree } from "./page/types";

/** A JSON object, keyed by property name. */
export interface LiveJsonObject {
  [key: string]: JsonValue;
}

/** A component a registered page serves, as plain JSON: the name of its block and its options. */
export interface LiveComponent {
  componentName: string;
  options?: LiveJsonObject;
  children?: LiveChild[];
}

/** A component under another one, with the placement the page gives it. */
export interface LiveChild extends LiveComponent {
  id: string;
  slot?: string;
  colSpan?: number;
}

/** A page the project registers, as the real dashboard serves it. */
export interface RegisteredPage {
  /** The page's full id, such as `settings.workspace.billing`. */
  id: string;
  /** As registered, an i18n key (`$…`) included. */
  title: string;
  icon?: string;
  description?: string;
  /** The full id of the category the page is filed under. */
  category?: string;
  order?: number;
  /** The path its block routes are served under, `/dms/pages/<slug>`. */
  api: string;
  /** The page's own and injected components, in the order the page draws them; `id` is the component's key. */
  components: LiveChild[];
}

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const jsonObjectSchema = z.record(z.string(), jsonValueSchema);

const colSpanSchema = z.number().optional();

/** The options of `component` as its JSON response holds them: functions and `undefined` dropped, as the page's layout route sends them. */
function plainOptions({
  options,
}: ComponentInfoSerialized): LiveJsonObject | undefined {
  const parsed = jsonObjectSchema.safeParse(
    JSON.parse(JSON.stringify(options ?? {})),
  );
  return parsed.success ? parsed.data : undefined;
}

function liveComponent(component: ComponentInfoSerialized): LiveComponent {
  const options = plainOptions(component);
  return {
    componentName: component.componentName,
    ...(options !== undefined && { options }),
    ...(component.children !== undefined &&
      component.children.length > 0 && {
        children: component.children.map(liveChild),
      }),
  };
}

function liveChild(child: ChildSerialized): LiveChild {
  const { data: colSpan } = colSpanSchema.safeParse(child.colSpan);
  return {
    id: child.id,
    ...liveComponent(child.component),
    ...(child.slot !== undefined && { slot: child.slot }),
    ...(colSpan !== undefined && { colSpan }),
  };
}

/**
 * The page `fullId` as the real dashboard serves it to a user who sees every
 * component: its own components with the installed extensions assembled in,
 * the slots resolved and each table view told its place. `undefined` when no
 * module registers the page, or it has not finished registering.
 */
export async function readRegisteredPage(
  fullId: string,
): Promise<RegisteredPage | undefined> {
  const metadata = pageMetadataByFullId.get(fullId);
  const info = metadata?.pageInfo;
  const layout = metadata && metadataOwner(metadata).layoutRef;
  if (!info || !layout) return undefined;
  const resolved = await ResolveComponentSlots(layout.components);
  const placed = withTableViewPlacements(resolved);
  const category = resolveCategoryInfo(info.category);
  return {
    id: info.fullId,
    title: info.displayName,
    ...(info.icon !== undefined && { icon: info.icon }),
    ...(info.description !== undefined && { description: info.description }),
    ...(category !== undefined && { category: category.fullId }),
    ...(info.order !== undefined && { order: info.order }),
    api: pageRoutePath(info.fullSlug),
    components: Object.entries(placed).map(([id, component]) => ({
      id,
      ...liveComponent(component),
    })),
  };
}

/** An entry of the real dashboard's menu: a category, or a page it opens. */
export interface RegisteredMenuNode {
  id: string;
  fullId: string;
  fullSlug: string;
  /** As registered, an i18n key (`$…`) included. */
  displayName: string;
  description?: string;
  icon?: string;
  /** Set on a page, the path it is served at; a category has none. */
  layoutUrl?: string;
  children: Record<string, RegisteredMenuNode>;
  /** The ids of `children` in the order the menu lists them. */
  childrenOrders: string[];
}

/** The settings of the real dashboard: its menu under the settings root, and the pages that menu opens. */
export interface RegisteredSettings {
  /** The settings root and everything the menu lists under it. */
  menu: RegisteredMenuNode;
  /** The root's own page, the overview, and every page the menu lists under it, as served. */
  pages: RegisteredPage[];
}

const SETTINGS_ROOT_ID = "settings";

function menuNodeOf(node: SiteLayoutTree): RegisteredMenuNode {
  const children = Object.fromEntries(
    node.childrenOrders.flatMap((key) => {
      const child = node.children[key];
      return child && !child.hidden && child.fullId !== ""
        ? [[key, menuNodeOf(child)] as const]
        : [];
    }),
  );
  return {
    id: node.id,
    fullId: node.fullId,
    fullSlug: node.fullSlug,
    displayName: node.displayName,
    ...(node.description !== undefined && { description: node.description }),
    ...(node.icon !== undefined && { icon: node.icon }),
    ...(node.layoutUrl !== undefined && { layoutUrl: node.layoutUrl }),
    children,
    childrenOrders: Object.keys(children),
  };
}

function pageIdsOf(node: RegisteredMenuNode): string[] {
  return [
    ...(node.layoutUrl === undefined ? [] : [node.fullId]),
    ...Object.values(node.children).flatMap(pageIdsOf),
  ];
}

/**
 * The settings of the real dashboard as the owner is served them: the menu
 * under the settings root, hidden entries left out, and each page it lists.
 * `undefined` while the settings root is not registered.
 */
export async function readRegisteredSettings(): Promise<
  RegisteredSettings | undefined
> {
  const root = navigationTree.children[SETTINGS_ROOT_ID];
  if (!root) return undefined;
  const menu = menuNodeOf(root);
  const pages = await Promise.all(pageIdsOf(menu).map(readRegisteredPage));
  return {
    menu,
    pages: pages.flatMap((page) => (page ? [page] : [])),
  };
}
