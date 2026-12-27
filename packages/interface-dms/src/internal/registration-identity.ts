/**
 * A registration crosses the interface boundary when the module implementing
 * the interface receives it, and the runtime hands that module a per-context
 * view of the object rather than the object itself. Reference equality does not
 * survive the round trip, so a registration that comes back from the
 * implementation is recognised by a token stamped on it instead.
 */
const REGISTRATION_TOKEN = Symbol.for(
  "@antelopejs/interface-dms:pageRegistration",
);

let nextRegistrationToken = 0;

type Stamped<T> = T & { [REGISTRATION_TOKEN]?: string };

/**
 * Token-based identity for one family of registrations.
 *
 * Two things need it. Comparing a registration the implementation handed back
 * against one held here cannot use `===`, and `RegisteringProxy` keys its own
 * bookkeeping by object reference — so a caller unregistering with the view it
 * holds would match nothing and silently leave the registration live. The
 * token survives the round trip, so it can stand in for the reference in the
 * first case and lead back to it in the second.
 *
 * @internal
 */
export class RegistrationIdentity<T extends object> {
  private readonly byToken = new Map<string, T>();

  constructor(private readonly kind: string) {}

  private tokenOf(value: T): string | undefined {
    const stamped: Stamped<T> = value;
    return stamped[REGISTRATION_TOKEN];
  }

  /** Give a registration a fresh identity, replacing any it already carried. */
  public stamp(value: T): void {
    Object.defineProperty(value, REGISTRATION_TOKEN, {
      value: `${this.kind}:${(nextRegistrationToken += 1)}`,
      configurable: true,
      enumerable: false,
      writable: false,
    });
  }

  /**
   * Record the reference a registration is filed under, stamping it first if
   * nothing else did. Re-stamping here would orphan the identity an earlier
   * caller already handed out.
   */
  public remember(value: T): void {
    if (this.tokenOf(value) === undefined) this.stamp(value);
    const token = this.tokenOf(value);
    if (token === undefined) return;
    this.byToken.set(token, value);
  }

  /**
   * Drop a registration's reference once it is unregistered.
   *
   * Only the registration still holding the token forgets it: a hot reload
   * files the replacement before the departing one unwinds, and letting the
   * departing one delete would strand the live reference.
   */
  public forget(value: T): void {
    const token = this.tokenOf(value);
    if (token === undefined) return;
    if (this.byToken.get(token) !== value) return;
    this.byToken.delete(token);
  }

  /**
   * Resolve a registration back to the reference it was filed under.
   *
   * Returns the argument unchanged when it carries no token or names no live
   * registration, so an unknown one still reaches the proxy and is refused
   * there rather than here.
   */
  public resolve(value: T): T {
    const token = this.tokenOf(value);
    if (token === undefined) return value;
    return this.byToken.get(token) ?? value;
  }

  /**
   * Two absent registrations are not the same registration: the caller asks
   * whether a known one matches, and "nothing matches nothing" would let a
   * teardown claim something it never registered.
   */
  public isSame(left: T | undefined, right: T | undefined): boolean {
    if (!left || !right) return false;
    if (left === right) return true;
    const token = this.tokenOf(left);
    return token !== undefined && token === this.tokenOf(right);
  }
}
