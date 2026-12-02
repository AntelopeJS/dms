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
