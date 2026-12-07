import type {
  ControllerClass,
  ParameterProvider,
} from "@antelopejs/interface-api";
import type { Action, Component, ComponentTargetInput } from "../component";
import type { PermissionGate } from "../permission-gate";

/**
 * Where the DMS doctor reads what a route, a model injection or a component
 * declared, which the registries do not keep. Each fact is a non-enumerable
 * own property under a `Symbol.for` key: a module sees the interface through a
 * per-context view, where a `WeakMap` keyed on the value would miss.
 */
const GUARD_KEY = Symbol.for("@antelopejs/interface-dms:guard");
const DECLARED_ACTIONS_KEY = Symbol.for(
  "@antelopejs/interface-dms:declaredActions",
);

/**
 * The guard decorators that stamp the provider they install.
 *
 * @internal
 */
export const AUTH_GUARD_KINDS = [
  "AuthUser",
  "AuthRawUser",
  "IfAuthUser",
  "AuthUserWithPermission",
  "AuthOwnerOnly",
  "AuthTenantMember",
  "AuthTenantOwner",
] as const;

/** @internal */
export type AuthGuardKind = (typeof AUTH_GUARD_KINDS)[number];

/**
 * What a guard's provider says about the check it makes.
 *
 * @internal
 */
export interface GuardStamp {
  guard: AuthGuardKind;
  /** The component, page or action an `AuthUserWithPermission` requires the permission of. */
  target?: ComponentTargetInput | ControllerClass | Action;
  /** The table action a table-view route checks for the caller before it runs. */
  tableAction?: string;
}

/**
 * A gated declaration of a component that calls a route: a custom row action
 * or a custom button, as it wrote its gate and target before serialization
 * stripped the gate.
 *
 * @internal
 */
export interface DeclaredAction {
  kind: "row-action" | "button";
  /** The declaration's `id`, or its `label` when it names none. */
  name: string;
  gate: PermissionGate;
  /** The route its target calls; absent for a target that calls none. */
  call?: { url: string; method: string };
}

interface StampSlots {
  [GUARD_KEY]?: GuardStamp;
  [DECLARED_ACTIONS_KEY]?: readonly DeclaredAction[];
}

type StampValue = GuardStamp | boolean | readonly DeclaredAction[];

/** One stamped value: reads and writes the slots the doctor reads, as own non-enumerable properties. */
class Stamped<T extends object> {
  constructor(private readonly owner: T) {}

  private get slots(): T & StampSlots {
    return this.owner;
  }

  private write(key: symbol, value: StampValue): void {
    Object.defineProperty(this.owner, key, {
      value,
      enumerable: false,
      configurable: true,
      writable: true,
    });
  }

  get guard(): GuardStamp | undefined {
    return this.slots[GUARD_KEY];
  }

  set guard(value: GuardStamp) {
    this.write(GUARD_KEY, value);
  }

  get declaredActions(): readonly DeclaredAction[] {
    return this.slots[DECLARED_ACTIONS_KEY] ?? [];
  }

  set declaredActions(value: readonly DeclaredAction[]) {
    this.write(DECLARED_ACTIONS_KEY, value);
  }
}

/**
 * Records on `provider` the guard it implements.
 *
 * @internal
 */
export function stampGuard(
  provider: ParameterProvider,
  guard: GuardStamp,
): void {
  new Stamped(provider).guard = guard;
}

/**
 * The guard `provider` was stamped with, `undefined` for any other provider.
 *
 * @internal
 */
export function readGuardStamp(
  provider: ParameterProvider,
): GuardStamp | undefined {
  return new Stamped(provider).guard;
}

/**
 * Records on a guard's provider the table action it checks.
 *
 * @internal
 */
export function stampGuardAction(
  provider: ParameterProvider,
  tableAction: string,
): void {
  const current = readGuardStamp(provider);
  if (current) stampGuard(provider, { ...current, tableAction });
}

/**
 * Records the gated actions a component declared, replacing the earlier ones.
 *
 * @internal
 */
export function stampDeclaredActions(
  component: Component,
  actions: readonly DeclaredAction[],
): void {
  new Stamped(component).declaredActions = actions;
}

/**
 * The gated actions `component` declared, none for a component that stamped
 * none.
 *
 * @internal
 */
export function readDeclaredActions(
  component: Component,
): readonly DeclaredAction[] {
  return new Stamped(component).declaredActions;
}
