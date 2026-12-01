import { GetResponsibleModule } from "@antelopejs/interface-core";
import type { CategoryInfo, ModuleInfo, PageInfo } from "../page/types";
import type { TenantAccessGateInfo } from "../tenant-access";

/**
 * A registration the DMS runtime keeps by what the registering module filed.
 *
 * @internal
 */
export type OwnedRegistration =
  | CategoryInfo
  | ModuleInfo
  | PageInfo
  | TenantAccessGateInfo;

/**
 * The property a registration carries to name the module that filed it. A
 * callback attached to a `RegisteringProxy` runs in the context it was
 * attached in, and the proxy keeps its registrations private, so the runtime
 * cannot ask who registered what: the interface stamps it before the
 * registration crosses. A symbol property survives the per-context view the
 * runtime receives, as the page registration token does.
 */
const REGISTRATION_OWNER = Symbol.for(
  "@antelopejs/interface-dms:registrationOwner",
);

type Stamped = OwnedRegistration & { [REGISTRATION_OWNER]?: string };

/**
 * Records the module whose work is running as the owner of `registration`.
 * Leaves it unstamped when no module is running, so a registration made
 * outside one reads as owned by none.
 *
 * @internal
 */
export function stampRegistrationOwner(registration: OwnedRegistration): void {
  const owner = GetResponsibleModule();
  if (owner === undefined) return;
  Object.defineProperty(registration, REGISTRATION_OWNER, {
    value: owner,
    configurable: true,
    enumerable: false,
    writable: false,
  });
}

/**
 * The id of the module that filed `registration`, as the runtime knows the
 * module; undefined when it was filed outside any module.
 *
 * @internal
 */
export function registrationOwnerOf(
  registration: OwnedRegistration,
): string | undefined {
  const stamped: Stamped = registration;
  return stamped[REGISTRATION_OWNER];
}
