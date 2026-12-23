import { Logging } from "@antelopejs/interface-core/logging";
import type {
  ChildSerialized,
  ComponentInfoSerialized,
} from "@antelopejs/interface-dms/component";
import { ResolveComponentSlots } from "@antelopejs/interface-dms/internal/component-slots";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { resolveCategoryInfo } from "@antelopejs/interface-dms/page/internal/category-resolution";
import { assembleLayoutComponents } from "@antelopejs/interface-dms/page/internal/extension-assembly";
import { withComponentHeaderButtons } from "@antelopejs/interface-dms/page/internal/layout-filter";
import {
  filterPageComponents,
  filterPageHeader,
} from "@antelopejs/interface-dms/page/internal/metadata-layout-response";
import { metadataOwner } from "@antelopejs/interface-dms/page/internal/metadata-owner";
import {
  pageExtensionOwnerOf,
  pageMetadataByFullId,
} from "@antelopejs/interface-dms/page/internal/registry";
import { withTableViewPlacements } from "@antelopejs/interface-dms/page/internal/table-view-ids";
import { z } from "zod";
import type {
  LiveChild,
  LiveComponent,
  LiveJsonObject,
  RegisteredMenuNode,
  RegisteredPage,
  RegisteredSettings,
  ServedHeaderButton,
  ServedPage,
} from "../../types";
import { ownValue, pagesBySlug } from "../../utils";
import { navigationTree } from "./page/state";
import { registeredQuickAction } from "./quick-actions";
import type { SiteLayoutTree } from "./page/types";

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

const everyPermission = () => new Set(["*"]);

/** The owner's read of a page, with no user, so no hook or loader reads a row. */
const OWNER_CONTEXT = { tenantId: DEFAULT_TENANT_ID, user: undefined };

/**
 * The page `fullId`, settled, with the components it serves the owner;
 * undefined when no module registers it, or it failed to register.
 */
async function serveComponents(fullId: string, keepExtension: ExtensionFilter) {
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
  const resolved = await ResolveComponentSlots(assembled);
  const served =
    info.publicAccess === true || owner.skipComponentPermissions
      ? resolved
      : await filterPageComponents(
          metadata,
          resolved,
          everyPermission(),
          OWNER_CONTEXT,
        );
  return { metadata, info, owner, served };
}

type ServedComponents = NonNullable<
  Awaited<ReturnType<typeof serveComponents>>
>;

function registeredPageOf({
  info,
  owner,
  served,
}: ServedComponents): RegisteredPage {
  const declared = declaredPaths(owner.ownComponents);
  const placed = withTableViewPlacements(served);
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

/**
 * The page `fullId` as the real dashboard serves it to a user who sees every
 * component: its own components with the extensions `keepExtension` keeps
 * assembled in (all of them by default), the slots resolved, the options its
 * `onFilter` hooks set, and each table view told its place. The hooks run as
 * the layout route runs them for the owner, with no user, so none reads a row,
 * and not at all on a page the route serves unfiltered. It waits for the page
 * to finish registering and for the extensions registered against it to be
 * applied, so what it reads is the settled layout. `undefined` when no module registers the page, or it failed
 * to register.
 */
export async function readRegisteredPage(
  fullId: string,
  keepExtension: ExtensionFilter = keepEveryExtension,
): Promise<RegisteredPage | undefined> {
  const page = await serveComponents(fullId, keepExtension);
  return page && registeredPageOf(page);
}

const servedLayoutSchema = z.object({
  fullWidth: z.boolean().optional(),
  hideHeader: z.boolean().optional(),
  fillHeight: z.boolean().optional(),
  hideBrand: z.boolean().optional(),
  hideFooter: z.boolean().optional(),
  headerActions: z
    .array(
      z.object({
        label: z.string(),
        icon: z.string().optional(),
        color: z.string().optional(),
        variant: z.string().optional(),
        target: z
          .object({ type: z.string(), id: z.string().optional() })
          .optional(),
      }),
    )
    .default([]),
});

type HeaderAction = z.infer<typeof servedLayoutSchema>["headerActions"][number];

/**
 * A header button as the header draws it: one that runs a quick action takes
 * its label and icon from it, and shows only while it is registered.
 */
function headerButtonsOf({
  target,
  ...button
}: HeaderAction): ServedHeaderButton[] {
  if (target?.type !== "quickAction") return [button];
  const action =
    target.id === undefined ? undefined : registeredQuickAction(target.id);
  if (!action) return [];
  const { displayName, icon } = action;
  return [
    {
      ...button,
      label: button.label || displayName,
      icon: button.icon ?? icon,
    },
  ];
}

/**
 * The full id of the page served at `route`, its pattern (`/quotes/:id`) for a
 * page that shows a record; undefined when no module registers one there.
 */
export function servedPageIdAt(route: string): string | undefined {
  return ownValue(pagesBySlug, route)?.fullId;
}

/**
 * The page {@link readRegisteredPage} reads, every extension assembled in,
 * with what its layout draws around its blocks: the options of its header and
 * the buttons there, those its blocks place in it included. A button that
 * acts on the record of the page is left out, since no record is read.
 */
export async function readServedPage(
  fullId: string,
): Promise<ServedPage | undefined> {
  const page = await serveComponents(fullId, keepEveryExtension);
  if (!page) return undefined;
  const { metadata, owner, served } = page;
  const layout =
    owner.layoutRef &&
    withComponentHeaderButtons(
      await filterPageHeader(
        metadata,
        owner.layoutRef,
        () => Promise.resolve(everyPermission()),
        OWNER_CONTEXT,
        undefined,
      ),
      served,
    );
  const read = servedLayoutSchema.safeParse(layout?.options ?? {});
  const { headerActions = [], ...frame } = read.success ? read.data : {};
  return {
    ...registeredPageOf(page),
    frame,
    headerActions: headerActions.flatMap(headerButtonsOf),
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
