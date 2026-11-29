import { permissionIdAncestors } from "@antelopejs/interface-dms/internal/permission-ids";
import { withRequiredPermissions } from "@antelopejs/interface-dms/internal/permission-requirements";
import type {
  Permission,
  PermissionTree,
} from "@antelopejs/interface-dms/permissions";
import type {
  RoleDeclaration,
  RoleGrant,
} from "@antelopejs/interface-dms/roles";

/** The permissions the DMS can grant, by id. */
export type PermissionCatalogue = ReadonlyMap<string, Permission>;

const DEEP_SEGMENT = "**";
const expressions = new Map<string, RegExp>();

function segmentExpression(segment: string): string {
  return segment
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("[^.]*");
}

function deepExpression(first: boolean, last: boolean): string {
  if (first && last) return ".*";
  if (first) return "(?:[^.]+\\.)*";
  if (last) return "(?:\\..+)?";
  return "(?:\\.[^.]+)*";
}

function expressionOf(pattern: string): RegExp {
  const known = expressions.get(pattern);
  if (known) return known;
  const segments = pattern.split(".");
  const body = segments
    .map((segment, index) => {
      const last = index === segments.length - 1;
      if (segment === DEEP_SEGMENT) return deepExpression(index === 0, last);
      const afterLeadingDeep = index === 1 && segments[0] === DEEP_SEGMENT;
      const separator = index === 0 || afterLeadingDeep ? "" : "\\.";
      return separator + segmentExpression(segment);
    })
    .join("");
  const expression = new RegExp(`^${body}$`);
  expressions.set(pattern, expression);
  return expression;
}

/**
 * Whether `pattern` matches the permission id `id`: `*` stands for any text
 * within a segment, and a whole segment `**` for any number of segments, none
 * included.
 */
export function matchesPermissionPattern(pattern: string, id: string): boolean {
  return expressionOf(pattern).test(id);
}

/** Flattens the registered permission tree (`GetPermissions`) by id. */
export function catalogueOf(
  tree: Record<string, PermissionTree>,
): PermissionCatalogue {
  const found = new Map<string, Permission>();
  const visit = (nodes: Record<string, PermissionTree>) => {
    for (const node of Object.values(nodes)) {
      if (node.data) found.set(node.data.id, node.data);
      visit(node.children);
    }
  };
  visit(tree);
  return found;
}

/**
 * Whether holding `id` only reads: it is declared `read`, and so is every
 * registered permission it sits under. A form under a table's `add` writes.
 */
export function onlyReads(id: string, catalogue: PermissionCatalogue): boolean {
  if (catalogue.get(id)?.access !== "read") return false;
  return permissionIdAncestors(id).every((ancestorId) => {
    const ancestor = catalogue.get(ancestorId);
    return !ancestor || ancestor.access === "read";
  });
}

function grantPicks(
  grant: RoleGrant,
  id: string,
  catalogue: PermissionCatalogue,
): boolean {
  return (
    matchesPermissionPattern(grant.pattern, id) &&
    !grant.except?.some((pattern) => matchesPermissionPattern(pattern, id)) &&
    (grant.access === "write" || onlyReads(id, catalogue))
  );
}

/**
 * The registered permissions `role`'s grants pick. A `defaultGranted`
 * permission is left out: every caller holds it without a role.
 */
export function pickedPermissions(
  role: RoleDeclaration,
  catalogue: PermissionCatalogue,
): string[] {
  return [...catalogue.values()]
    .filter(
      (permission) =>
        !permission.defaultGranted &&
        role.grants.some((grant) =>
          grantPicks(grant, permission.id, catalogue),
        ),
    )
    .map((permission) => permission.id);
}

/**
 * What `role` is stored with: the permissions its grants pick, completed as
 * the roles editor completes a saved role, sorted.
 */
export async function declaredRolePermissions(
  role: RoleDeclaration,
  catalogue: PermissionCatalogue,
): Promise<string[]> {
  const completed = await withRequiredPermissions(
    pickedPermissions(role, catalogue),
  );
  return completed.sort();
}
