import { GetResponsibleModule } from "@antelopejs/interface-core";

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

type Stamped<T> = T & { [REGISTRATION_OWNER]?: string };

/**
 * Stamps registrations of one family with the module that filed them and reads
 * the stamp back. It names no registration type, so it imports none.
 *
 * @internal
 */
export class RegistrationOwners<T extends object> {
  /**
   * Records the module whose work is running as the owner of `registration`.
   * Leaves it unstamped when no module is running, so a registration made
   * outside one reads as owned by none.
   */
  public stamp(registration: T): void {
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
   */
  public ownerOf(registration: T): string | undefined {
    const stamped: Stamped<T> = registration;
    return stamped[REGISTRATION_OWNER];
  }
}

/** @internal */
export const registrationOwners = new RegistrationOwners<object>();
