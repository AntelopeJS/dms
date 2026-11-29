import { RegisteringProxy } from "@antelopejs/interface-core";
import type { PermissionAccess } from "./permissions";

/**
 * Permissions a declared role holds, picked by id over the permissions the
 * DMS registers.
 */
export interface RoleGrant {
  /**
   * A permission id, where `*` in a segment stands for any text in that
   * segment and a whole segment `**` for any number of segments, none
   * included: `pages.stock.**` is the page `pages.stock` and everything in
   * it, `**.export` every table's export, and `**` alone every permission.
   */
  pattern: string;
  /**
   * `read` keeps the permissions declared `read` ({@link PermissionAccess})
   * that sit under nothing declared otherwise: a component under a table's
   * `add` is left out with it. A permission whose access is unknown is left
   * out. `write` keeps every permission `pattern` matches.
   */
  access: PermissionAccess;
  /** Patterns of ids left out, though `pattern` matches them. */
  except?: string[];
}

/**
 * A role a module ships ready to assign. The DMS creates it in every tenant
 * and keeps it up to date with the declaration until an administrator changes
 * it (see {@link DeclareRoles}).
 */
export interface RoleDeclaration {
  /**
   * Stable identity of the role across starts, whatever an administrator
   * renames it to: lowercase letters, digits and dashes, starting with a
   * letter or a digit.
   */
  key: string;
  /** The role's name, at most 80 characters. */
  name: string;
  /** What the role is for, shown in the roles editor, at most 240 characters. */
  description?: string;
  grants: RoleGrant[];
}

const ROLE_KEY_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const ROLE_NAME_MAX_LENGTH = 80;
const ROLE_DESCRIPTION_MAX_LENGTH = 240;

function assertDeclaration(role: RoleDeclaration): void {
  if (!ROLE_KEY_PATTERN.test(role.key))
    throw new Error(
      `DeclareRoles: the key "${role.key}" must be lowercase letters, digits and dashes`,
    );
  const name = role.name.trim();
  if (name.length === 0 || name.length > ROLE_NAME_MAX_LENGTH)
    throw new Error(
      `DeclareRoles: the role "${role.key}" needs a name of 1 to ${ROLE_NAME_MAX_LENGTH} characters`,
    );
  if ((role.description ?? "").length > ROLE_DESCRIPTION_MAX_LENGTH)
    throw new Error(
      `DeclareRoles: the description of the role "${role.key}" is longer than ${ROLE_DESCRIPTION_MAX_LENGTH} characters`,
    );
}

/**
 * @internal
 */
export namespace internal {
  export const DeclareRole = new RegisteringProxy<
    (key: string, role: RoleDeclaration) => void
  >();
}

/**
 * Declares roles every tenant starts with, in the native roles of the DMS.
 *
 * - A tenant gets them as it is provisioned.
 * - Once every module has started, and when a module declares roles later,
 *   the DMS brings each tenant's declared roles to their declarations: a page
 *   added since lands in the roles whose grants match it.
 * - The DMS updates a declared role only while its name, description and
 *   permissions are still what the DMS last wrote. Once an administrator
 *   changes any of them, the role is theirs and the DMS leaves it as it is.
 *   A declared role an administrator deleted is not created again.
 * - A role of the same name that the DMS did not create is never overwritten:
 *   the declared role is skipped in that tenant.
 *
 * A role is stored as the roles editor stores one, with every permission its
 * grants pick, the ids those sit under and their dependencies. Call it from
 * `construct`. The declarations are withdrawn when the module stops, and the
 * roles already created stay.
 *
 * @throws When a key is declared twice or a declaration is malformed
 */
export function DeclareRoles(roles: RoleDeclaration[]): void {
  const keys = new Set<string>();
  for (const role of roles) {
    assertDeclaration(role);
    if (keys.has(role.key))
      throw new Error(`DeclareRoles: the key "${role.key}" is declared twice`);
    keys.add(role.key);
  }
  for (const role of roles) internal.DeclareRole.register(role.key, role);
}
