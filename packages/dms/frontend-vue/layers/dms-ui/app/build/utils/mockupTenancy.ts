import type { PreviewNode } from "./blockPreview";
import type {
  PreviewHiddenRows,
  PreviewWorkspace,
} from "./blockPreviewNavigation";
import {
  isWritableObject,
  type JsonWritable,
  type JsonWritableObject,
} from "./json";
import { isString } from "../../../../dms-core/app/utils/type-check";
import { mockupEndpoint } from "./mockup";
import type { MockupEntityState } from "./mockupEntities";
import type { MockupTenant } from "./mockupTenants";

/**
 * The tenant SaaS mode shows: `preferred` while the spec still lists it, else
 * the first one; undefined when the spec lists none.
 */
export function activeTenantId(
  tenants: readonly MockupTenant[],
  preferred: string | undefined,
): string | undefined {
  return tenants.some((tenant) => tenant.id === preferred)
    ? preferred
    : tenants[0]?.id;
}

function scopedFields(
  fields: JsonWritableObject,
  from: string,
  to: string,
): JsonWritableObject {
  return Object.fromEntries(
    Object.entries(fields).map(([key, field]) => [
      key,
      field === undefined ? undefined : scopedJson(field, from, to),
    ]),
  );
}

function scopedJson(
  value: JsonWritable,
  from: string,
  to: string,
): JsonWritable {
  if (isString(value)) {
    return value.startsWith(from) ? `${to}${value.slice(from.length)}` : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scopedJson(item, from, to));
  }
  return isWritableObject(value) ? scopedFields(value, from, to) : value;
}

function scopedNode(node: PreviewNode, from: string, to: string): PreviewNode {
  return {
    ...node,
    ...(node.options && { options: scopedFields(node.options, from, to) }),
    ...(node.children && {
      children: node.children.map((child) => scopedNode(child, from, to)),
    }),
  };
}

/**
 * `tree` with every string that starts at the mockup's fixture routes,
 * `/api/mockup/<name>/pages/`, moved under the tenant's,
 * `/api/mockup/<name>/tenants/<tenant>/pages/`, at any depth. What follows
 * the prefix, a suffix or a query, stays as it is; any other string stays too.
 */
export function withTenantFixtures(
  tree: readonly PreviewNode[],
  name: string,
  tenant: string,
): PreviewNode[] {
  const from = mockupEndpoint(name, "/pages/");
  const to = mockupEndpoint(
    name,
    `/tenants/${encodeURIComponent(tenant)}/pages/`,
  );
  return tree.map((node) => scopedNode(node, from, to));
}

const FIXTURE_BATCH_ROUTE = /^(\/api\/mockup\/[^/]+)\/pages\//;

/**
 * `route`, the fixture batch of a page of the mockup, as the tenant `tenant`
 * sees it: moved under the tenant's routes, as {@link withTenantFixtures}
 * moves a tree's.
 */
export function tenantFixtureRoute(route: string, tenant: string): string {
  return route.replace(
    FIXTURE_BATCH_ROUTE,
    (_, mockup: string) =>
      `${mockup}/tenants/${encodeURIComponent(tenant)}/pages/`,
  );
}

/**
 * Each tenant-scoped entity the page `page` holds, with the rows of the
 * tenant `tenant` it shows out of all its rows; empty for a page that holds
 * none.
 */
export function hiddenRows(
  entities: readonly MockupEntityState[] | undefined,
  page: string | undefined,
  tenant: string,
): PreviewHiddenRows[] {
  return (entities ?? []).flatMap((entity) =>
    entity.tenantScoped === true &&
    page !== undefined &&
    entity.pages.includes(page)
      ? [
          {
            entity: entity.name,
            shown: entity.rows.filter((row) => row.tenantId === tenant).length,
            total: entity.rows.length,
          },
        ]
      : [],
  );
}

/**
 * What the preview's sidebar and banner draw of SaaS mode: the tenants of
 * `spec`, the active one and the rows hidden on `page`. Undefined when there
 * is no active tenant, which is the case in single-tenant mode and for a spec
 * that lists no tenant.
 */
export function mockupWorkspace(
  spec:
    | {
        tenants?: readonly MockupTenant[];
        entities?: readonly MockupEntityState[];
      }
    | undefined,
  tenant: string | undefined,
  page: string | undefined,
): PreviewWorkspace | undefined {
  const tenants = spec?.tenants;
  if (tenant === undefined || !tenants?.length) return undefined;
  return {
    tenants: [...tenants],
    active: tenant,
    hidden: hiddenRows(spec?.entities, page, tenant),
  };
}

/** The id of the one workspace a spec names in its sidebar. */
const DECLARED_WORKSPACE_ID = "declared";

/**
 * The workspace the frame draws when the spec names one in `sidebar.workspace`
 * and SaaS mode gives none: one tenant, fixed, so the switcher opens nothing.
 * `tenancy`, the workspace SaaS mode draws, wins when there is one.
 */
export function mockupSidebarWorkspace(
  spec:
    | {
        tenants?: readonly MockupTenant[];
        entities?: readonly MockupEntityState[];
        sidebar?: { workspace?: { name: string; plan?: string } };
      }
    | undefined,
  tenant: string | undefined,
  page: string | undefined,
): PreviewWorkspace | undefined {
  const tenancy = mockupWorkspace(spec, tenant, page);
  if (tenancy) return tenancy;
  const declared = spec?.sidebar?.workspace;
  if (!declared) return undefined;
  return {
    tenants: [
      {
        id: DECLARED_WORKSPACE_ID,
        name: declared.name,
        ...(declared.plan !== undefined && { plan: declared.plan }),
      },
    ],
    active: DECLARED_WORKSPACE_ID,
    hidden: [],
    fixed: true,
  };
}
