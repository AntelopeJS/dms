import { Logging } from "@antelopejs/interface-core/logging";
import type {
  ChildSerialized,
  ComponentInfoSerialized,
} from "@antelopejs/interface-dms/component";
import { ResolveComponentSlots } from "@antelopejs/interface-dms/internal/component-slots";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { resolveCategoryInfo } from "@antelopejs/interface-dms/page/internal/category-resolution";
import { assembleLayoutComponents } from "@antelopejs/interface-dms/page/internal/extension-assembly";
import { metadataOwner } from "@antelopejs/interface-dms/page/internal/metadata-owner";
import {
  pageExtensionOwnerOf,
  pageMetadataByFullId,
} from "@antelopejs/interface-dms/page/internal/registry";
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
  /** Set on a block the page does not declare: an extension injected it, or a slot resolved it. No `before` or `after` anchor of a running extension can name it. */
  injected?: true;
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
  /** The component name of the layout the page is served in, such as `dms-settings-layout`. */
  layout?: string;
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

/** The dotted paths of the components a page declares: its own blocks, and the children each of them declares. */
function declaredPaths(
  own: Record<string, ComponentInfoSerialized>,
): ReadonlySet<string> {
  const paths = new Set<string>();
  const add = (component: ComponentInfoSerialized, path: string): void => {
    paths.add(path);
    for (const child of component.children ?? []) {
      add(child.component, `${path}.${child.id}`);
    }
  };
  for (const [key, component] of Object.entries(own)) add(component, key);
  return paths;
}

function liveComponent(
  component: ComponentInfoSerialized,
  path: string,
  declared: ReadonlySet<string>,
): LiveComponent {
  const options = plainOptions(component);
  return {
    componentName: component.componentName,
    ...(options !== undefined && { options }),
    ...(component.children !== undefined &&
      component.children.length > 0 && {
        children: component.children.map((child) =>
          liveChild(child, `${path}.${child.id}`, declared),
        ),
      }),
  };
}

function liveChild(
  child: ChildSerialized,
  path: string,
  declared: ReadonlySet<string>,
): LiveChild {
  const { data: colSpan } = colSpanSchema.safeParse(child.colSpan);
  return {
    id: child.id,
    ...liveComponent(child.component, path, declared),
    ...(!declared.has(path) && { injected: true as const }),
    ...(child.slot !== undefined && { slot: child.slot }),
    ...(colSpan !== undefined && { colSpan }),
  };
}

/** Whether a page's reading keeps the extension the module `owner` registered; `owner` is undefined for one registered outside any module. */
export type ExtensionFilter = (owner: string | undefined) => boolean;

const keepEveryExtension: ExtensionFilter = () => true;

/**
 * The page `fullId` as the real dashboard serves it to a user who sees every
 * component: its own components with the extensions `keepExtension` keeps
 * assembled in (all of them by default), the slots resolved and each table
 * view told its place. It waits for the page to finish registering and for the
 * extensions registered against it to be applied, so what it reads is the
 * settled layout. `undefined` when no module registers the page, or it failed
 * to register.
 */
export async function readRegisteredPage(
  fullId: string,
  keepExtension: ExtensionFilter = keepEveryExtension,
): Promise<RegisteredPage | undefined> {
  const metadata = pageMetadataByFullId.get(fullId);
  if (!metadata?.pageInfo) return undefined;
  await metadata.SyncExtensions().catch(() => undefined);
  const info = metadata.pageInfo;
  if (!info || !metadata.AcceptsExtensions()) return undefined;
  const owner = metadataOwner(metadata);
  const assembled = assembleLayoutComponents(
    owner.ownComponents,
    [...owner.extensionEntries]
      .filter(([extension]) => keepExtension(pageExtensionOwnerOf(extension)))
      .flatMap(([, entries]) => entries),
  );
  const declared = declaredPaths(owner.ownComponents);
  const resolved = await ResolveComponentSlots(assembled);
  const placed = withTableViewPlacements(resolved);
  const category = resolveCategoryInfo(info.category);
  const layout = owner.layoutRef?.layout?.componentName;
  return {
    id: info.fullId,
    title: info.displayName,
    ...(info.icon !== undefined && { icon: info.icon }),
    ...(info.description !== undefined && { description: info.description }),
    ...(category !== undefined && { category: category.fullId }),
    ...(info.order !== undefined && { order: info.order }),
    api: pageRoutePath(info.fullSlug),
    ...(layout !== undefined && { layout }),
    components: Object.entries(placed).map(([id, component]) =>
      liveChild({ id, component }, id, declared),
    ),
  };
}

/** Reads the page `fullId`, as {@link readRegisteredPage} does. */
export type PageReader = (
  fullId: string,
) => Promise<RegisteredPage | undefined>;

/**
 * Reads `fullId` with `read`. A page it fails to read is logged and answers
 * `undefined`, so one unreadable page does not fail what lists many.
 */
export async function readOrLog(
  read: PageReader,
  fullId: string,
): Promise<RegisteredPage | undefined> {
  try {
    return await read(fullId);
  } catch (error) {
    Logging.Warn(
      `[dms] The mockup viewer leaves the page "${fullId}" out: reading it failed:`,
      error,
    );
    return undefined;
  }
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
 * under the settings root, hidden entries left out, and each page it lists,
 * read with `readPage`. A page that cannot be read is left out of `pages`,
 * not from the menu. `undefined` while the settings root is not registered.
 */
export async function readRegisteredSettings(
  readPage: PageReader = readRegisteredPage,
): Promise<RegisteredSettings | undefined> {
  const root = navigationTree.children[SETTINGS_ROOT_ID];
  if (!root) return undefined;
  const menu = menuNodeOf(root);
  const pages = await Promise.all(
    pageIdsOf(menu).map((id) => readOrLog(readPage, id)),
  );
  return {
    menu,
    pages: pages.flatMap((page) => (page ? [page] : [])),
  };
}
