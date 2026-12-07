import {
  type Action,
  type ComponentInfoSerialized,
  IsAction,
} from "@antelopejs/interface-dms/component";
import { readDeclaredActions } from "@antelopejs/interface-dms/internal/route-stamps";
import { resolvePermissionGateId } from "@antelopejs/interface-dms/internal/permission-gate";
import { metadataOwner } from "@antelopejs/interface-dms/page/internal/metadata-owner";
import { pageMetadataByFullId } from "@antelopejs/interface-dms/page/internal/registry";
import {
  type PageMetadata,
  pageRoutePath,
} from "@antelopejs/interface-dms/page";
import { pageController } from "@antelopejs/interface-dms/page/internal/page-controller";
import type { ControllerClass } from "@antelopejs/interface-api";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import type { ActionRecord, PageRecord, RouteCall } from "./inventory";

const FETCH_METHOD_DEFAULT = "GET";
const SUBMIT_METHOD_DEFAULT = "PUT";
const CALLING_TARGETS: ReadonlySet<string> = new Set([
  "api",
  "exportJob",
  "download",
]);
const TARGET_METHOD_DEFAULT = "POST";

const NoCalls = z
  .union([z.string(), z.number(), z.boolean(), z.null(), z.undefined()])
  .transform((): RouteCall[] => []);

function callsOfRecord(
  record: Record<string, string | RouteCall[]>,
): RouteCall[] {
  const own: RouteCall[] = [];
  const { fetchUrl, fetchUrlMethod, submitUrl, submitUrlMethod } = record;
  if (isString(fetchUrl)) {
    own.push({
      url: fetchUrl,
      method: isString(fetchUrlMethod) ? fetchUrlMethod : FETCH_METHOD_DEFAULT,
    });
  }
  if (isString(submitUrl)) {
    own.push({
      url: submitUrl,
      method: isString(submitUrlMethod)
        ? submitUrlMethod
        : SUBMIT_METHOD_DEFAULT,
    });
  }
  const nested = Object.values(record).flatMap((value) =>
    Array.isArray(value) ? value : [],
  );
  return [...own, ...nested];
}

/** The `fetchUrl` and `submitUrl` of every block below a serialized component, at any depth, with their methods. */
const CallsIn: z.ZodType<RouteCall[]> = z.lazy(() =>
  z.union([
    z.array(CallsIn).transform((lists) => lists.flat()),
    z
      .record(z.string(), z.union([z.string(), CallsIn]))
      .transform(callsOfRecord),
    NoCalls,
  ]),
);

/** The calls a serialized component's options make, none when it is not plain data. */
function callsOf(component: ComponentInfoSerialized): RouteCall[] {
  try {
    const parsed = CallsIn.safeParse(JSON.parse(JSON.stringify(component)));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

const HeaderButtons = z.object({
  headerActions: z
    .array(
      z.object({
        id: z.string(),
        permission: z
          .union([z.string(), z.custom<Action>((value) => IsAction(value))])
          .optional(),
        permissionId: z.string().optional(),
        target: z
          .object({
            type: z.string(),
            url: z.string().optional(),
            method: z.string().optional(),
          })
          .optional(),
      }),
    )
    .optional(),
});

function headerActionsOf(page: PageMetadata): ActionRecord[] {
  const owner = metadataOwner(page);
  const parsed = HeaderButtons.safeParse(owner.layoutRef?.layout?.options);
  if (!parsed.success) return [];
  return (parsed.data.headerActions ?? []).flatMap((button) => {
    const { target } = button;
    if (!target?.url || !CALLING_TARGETS.has(target.type)) return [];
    const gateId = resolvePermissionGateId(
      { permission: button.permission, permissionId: button.permissionId },
      owner.pagePermissionId,
    );
    if (gateId === undefined) return [];
    return [
      {
        kind: "header-button" as const,
        name: button.id,
        gateId,
        call: {
          url: target.url,
          method: target.method ?? TARGET_METHOD_DEFAULT,
        },
      },
    ];
  });
}

function declaredActionsOf(page: PageMetadata): ActionRecord[] {
  const { componentTrees } = metadataOwner(page);
  return [...componentTrees.values()].flatMap((nodes) =>
    nodes.flatMap((node) =>
      readDeclaredActions(node.component).flatMap((declared) => {
        const gateId = resolvePermissionGateId(
          declared.gate,
          node.permissionId,
        );
        if (gateId === undefined || declared.call === undefined) return [];
        return [
          {
            kind: declared.kind,
            name: declared.name,
            gateId,
            call: declared.call,
          },
        ];
      }),
    ),
  );
}

function blockCallsOf(page: PageMetadata): RouteCall[] {
  const components = metadataOwner(page).layoutRef?.components ?? {};
  return Object.values(components).flatMap(callsOf);
}

/** The pages registered now, with the calls their blocks and actions make. */
export function readPages(): PageRecord[] {
  return [...pageMetadataByFullId.values()].flatMap((page) => {
    const fullId = page.pageInfo?.fullId;
    if (fullId === undefined) return [];
    return [
      {
        fullId,
        blockCalls: blockCallsOf(page),
        actions: [...declaredActionsOf(page), ...headerActionsOf(page)],
      },
    ];
  });
}

/** A page, where its own routes live, and whether its controller serves them to everyone. */
export interface PageRoutes {
  fullId: string;
  /** The backend path of the page's own route, such as `/dms/pages/orders`. */
  routePath: string;
  /** The page is declared with `publicAccess: true`. */
  publicAccess: boolean;
  /** The class that serves the page's routes. */
  controller: ControllerClass;
}

/** The pages registered now, with where their routes live. */
export function readPageRoutes(): PageRoutes[] {
  return [...pageMetadataByFullId.values()].flatMap((page) => {
    const info = page.pageInfo;
    if (info === undefined) return [];
    return [
      {
        fullId: info.fullId,
        routePath: pageRoutePath(info.fullSlug),
        publicAccess: info.publicAccess === true,
        controller: pageController(page.target),
      },
    ];
  });
}
