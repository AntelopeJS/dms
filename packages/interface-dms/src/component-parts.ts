import type {
  ControllerClass,
  RequestContext,
} from "@antelopejs/interface-api";
import type { User } from "./auth/db";
import type { Tone } from "./tones";
import type { MaybePromise } from "./types";
import type { Action, Component, ComponentTarget } from "./component";

/** How the permission of an {@link Action} reads in the roles editor. */
export interface ActionDefinition {
  /** Accepts a `$` i18n key. */
  title: string;
  icon?: string;
  /** Accepts a `$` i18n key. */
  description?: string;
  /**
   * Other actions of the same component this one needs, by id: a table's
   * `edit` needs its `view`, the read that loads the row into the form. The
   * roles editor grants them with it, and a role is saved with them.
   */
  dependencies?: string[];
  /**
   * Gives the action to every member without a role grant; the roles editor
   * does not list it.
   */
  defaultGranted?: boolean;
}

/**
 * The permission a button requires: one of its own component's actions by id
 * (e.g. `"add"`), or an `Action` of any component.
 */
export type ButtonPermission = string | Action;

/**
 * A named affordance of a component that is not one of its actions — a table
 * view's toolbar button. Registered so a quick action can expose it and inherit
 * its permission instead of restating it.
 */
export interface ComponentButton {
  /** Unique in the component; a quick action names the button by it. */
  id: string;
  /**
   * One of the component's actions by name, or an `Action`. Absent, with
   * `permissionId`, when everyone who reaches the component may press it.
   */
  permission?: ButtonPermission;
  /** Absolute permission id the button requires; wins over `permission`. */
  permissionId?: string;
}

/**
 * A navigation badge's count with the tone it is drawn in: `error` for what
 * needs acting on now, `warning` for what to check, `primary` for an action
 * available, `success` for good news. `secondary` and `info` are accepted too.
 * Without a tone, or `neutral`, the badge keeps its grey look.
 */
export interface NavBadgeCount {
  /** A count of zero shows no badge. */
  count: number;
  tone?: Tone;
}

/**
 * A count a component publishes as the navigation badge of a page, read on
 * each page visit (see `ComponentBuilder.navBadge`). A table view's tab
 * declared with `navBadge` publishes one.
 */
export interface NavBadgeSource {
  /** The page the badge goes to; the component's own page when absent. */
  page?: ControllerClass;
  /**
   * The count for the caller of `ctx`: a number, drawn neutral, or a
   * {@link NavBadgeCount} that also gives its tone. It throws when the caller
   * may not read it.
   */
  count: (ctx: RequestContext, user: User) => Promise<number | NavBadgeCount>;
}

/**
 * A child in a {@link ComponentInfo}. Any other key, such as a column span,
 * reaches the frontend next to these.
 */
export interface ComponentChild<T = unknown, C = Component<T>> {
  /** Unique among its siblings; the last segment of its permission id. */
  id: string;
  component: C;
  /**
   * Named slot of the parent's frontend component that draws the child. Without
   * it, the child goes to the default slot.
   */
  slot?: string;
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published component children carry consumer-defined metadata in addition to their identity and component.
  [key: string]: unknown;
}

/**
 * A component before serialization, its children still {@link Component}
 * instances. The page layouts (`DefaultLayout()`) return one directly.
 */
export interface ComponentInfo<
  T = unknown,
  C = Component<T>,
  ChildType = ComponentChild<T, C>,
> {
  /** Name the frontend registers the component under. */
  componentName: string;
  /** Props of the frontend component. */
  options?: T;
  children?: ChildType[];
  /** The name a refresh reloads the block by: see `ComponentBuilder.refreshName`. */
  refreshName?: string;
}

/** A {@link ComponentChild} once serialized, its other keys kept. */
// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Serialized children preserve consumer metadata keys in the published contract.
export type ChildSerialized = {
  id: string;
  component: ComponentInfoSerialized;
  slot?: string;
  [key: string]: unknown;
};

/**
 * A component as a page layout carries it, each child replaced by its own
 * serialized form. `children` is `[]` when the component has none.
 */
export type ComponentInfoSerialized<T = unknown> = Omit<
  ComponentInfo<T>,
  "children"
> & {
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Serialized child metadata remains open to consumer-defined keys.
  children?: ChildSerialized[];
};

/** A {@link ComponentChild} holding any component, as `child()` adds it. */
export interface BaseComponentChild {
  /** Unique among its siblings; the last segment of its permission id. */
  id: string;
  component: Component;
  /**
   * Named slot of the parent's frontend component that draws the child. Without
   * it, the child goes to the default slot.
   */
  slot?: string;
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- The base child contract preserves arbitrary metadata forwarded by child serialization.
  [key: string]: unknown;
}

/** A page component itself or one of its nested positions. */
export type ComponentTargetInput = Component | ComponentTarget;

/**
 * A component's info, or a promise of it when building it takes a request or a
 * query. `serialize()` awaits it, `serializeSync()` refuses a promise.
 */
export type ComponentInfoPromise<T = unknown> = MaybePromise<
  ComponentInfo<T, Component<T>, BaseComponentChild>
>;
