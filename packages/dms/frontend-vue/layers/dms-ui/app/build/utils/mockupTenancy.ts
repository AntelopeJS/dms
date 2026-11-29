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
 * How the viewer shows the mockup: as written, or as one workspace of a SaaS
 * app sees it. `tenant` is the id of that workspace, and is absent when the
 * spec lists no tenant.
 */
export type MockupTenancy =
  { mode: "single" } | { mode: "saas"; tenant?: string };

/** The id of the module whose presence in a spec turns SaaS mode on. */
export const SAAS_MODULE_ID = "saas";

export const SINGLE_TENANCY: MockupTenancy = { mode: "single" };

/** The tenant `tenancy` shows: none in single-tenant mode, and in SaaS mode for a spec that lists no tenant. */
export function tenantOf(tenancy: MockupTenancy): string | undefined {
  return tenancy.mode === "saas" ? tenancy.tenant : undefined;
}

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
 * What the preview's sidebar and banner draw of SaaS mode: the tenants, the
 * active one and the rows hidden on `page`. Undefined in single-tenant mode
 * and for a spec that lists no tenant.
 */
export function mockupWorkspace(
  tenants: readonly MockupTenant[] | undefined,
  tenancy: MockupTenancy,
  entities: readonly MockupEntityState[] | undefined,
  page: string | undefined,
): PreviewWorkspace | undefined {
  if (
    tenancy.mode !== "saas" ||
    tenancy.tenant === undefined ||
    !tenants?.length
  ) {
    return undefined;
  }
  return {
    tenants: [...tenants],
    active: tenancy.tenant,
    hidden: hiddenRows(entities, page, tenancy.tenant),
  };
}
