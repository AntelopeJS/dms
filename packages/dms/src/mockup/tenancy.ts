import { z } from "zod";
import { jsonPointer } from "./json";
import type { MockupIssue, MockupSpec } from "./model";
import { pointingFixtures } from "./entities";
import { TENANT_ID_FIELD } from "./tenant-rows";
import { userText } from "./warning-text";

/** A tenant of the mockup's SaaS mode: its id, its name and, when it has one, its plan. */
const tenantSchema = z
  .object({
    id: z.string().min(1),
    name: z.string(),
    plan: z.string().optional(),
  })
  .strict();

export type MockupTenant = z.infer<typeof tenantSchema>;

/** The spec's top-level `fixtures`: the tenants the workspace switcher lists. */
export const specFixturesSchema = z
  .object({ tenants: z.array(tenantSchema) })
  .strict();

const tenantIdSchema = z.string();

/** The fixture keys of each spec page that answer the rows of a tenant-scoped entity, keyed by page id. */
export type TenantFixtures = ReadonlyMap<string, ReadonlySet<string>>;

/** The fixtures of `spec` that point at a tenant-scoped entity. */
export function tenantFixtures(spec: MockupSpec): TenantFixtures {
  const scoped = new Set(
    Object.entries(spec.entities ?? {}).flatMap(([name, entity]) =>
      entity.tenantScoped === true ? [name] : [],
    ),
  );
  const keys = new Map<string, Set<string>>();
  for (const { pageId, key, entity } of pointingFixtures(spec)) {
    if (!scoped.has(entity)) continue;
    keys.set(pageId, (keys.get(pageId) ?? new Set()).add(key));
  }
  return keys;
}

/**
 * What is wrong with the tenants of `spec`, each at its pointer: a tenant id
 * another tenant already has, and, once `fixtures.tenants` is there, a row of
 * a tenant-scoped entity whose `tenantId` names no tenant. The spec still
 * draws.
 */
export function tenantIssues(spec: MockupSpec): MockupIssue[] {
  const tenants = spec.fixtures?.tenants;
  if (!tenants) return [];
  const known = new Set<string>();
  const duplicates = tenants.flatMap((tenant, index): MockupIssue[] => {
    const seen = known.has(tenant.id);
    known.add(tenant.id);
    return seen
      ? [
          {
            path: jsonPointer(["fixtures", "tenants", index, "id"]),
            message: `another tenant already has the id "${tenant.id}"`,
            ...userText(
              `Two tenants share the id "${tenant.id}"`,
              "Give one of them another id",
            ),
          },
        ]
      : [];
  });
  const scoped = tenantFixtures(spec);
  const strays = pointingFixtures(spec).flatMap((fixture) =>
    scoped.get(fixture.pageId)?.has(fixture.key)
      ? fixture.rows.flatMap((row, at): MockupIssue[] => {
          const read = tenantIdSchema.safeParse(row[TENANT_ID_FIELD]);
          const id = read.success ? read.data : undefined;
          return id !== undefined && !known.has(id)
            ? [
                {
                  path: jsonPointer([
                    "pages",
                    fixture.index,
                    "fixtures",
                    fixture.key,
                    "rows",
                    at,
                    TENANT_ID_FIELD,
                  ]),
                  message: `no tenant has the id "${id}": the tenants are ${[...known].join(", ")}`,
                  ...userText(
                    `No tenant has the id "${id}"`,
                    "Add the tenant, or fix the row's tenantId",
                  ),
                },
              ]
            : [];
        })
      : [],
  );
  return [...duplicates, ...strays];
}
