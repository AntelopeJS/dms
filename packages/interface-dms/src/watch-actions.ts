/** Stands for a component whose id is not known when a watch is declared. */
export const ComponentId = {
  /** The component whose options carry the watch. */
  SELF: "$component:self",
} as const;

/** A condition on the data of a watched event. */
export interface WatchActionCondition {
  /** Dotted path in the event's data, such as `fieldId` or `row.status`. */
  key: string;
  /** Compared with `===`, so an object or an array never matches. */
  value: unknown;
}

/**
 * The parameters each watch function takes, by function id. A module that
 * registers a function of its own augments it to type the `params` of
 * `watch()`.
 */
export interface WatchFunctionParamMap {}

/**
 * The `params` of the watch function `F`: its entry in
 * {@link WatchFunctionParamMap}, or any object when it has none.
 */
export type WatchFunctionParams<F extends string> =
  F extends keyof WatchFunctionParamMap
    ? WatchFunctionParamMap[F]
    : // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Unregistered watch functions have application-owned payloads; preserve the published fallback.
      Record<string, unknown> | undefined;

/** A watch as the options of a component carry it to the frontend. */
export interface WatchAction {
  /**
   * Id of the component whose events it listens to. `watch()` and `watchOn()`
   * always write {@link ComponentId.SELF}.
   */
  component: string;
  event: string;
  /**
   * Id of a function the frontend registers. An id no function is registered
   * under is skipped, and a throw in the function is ignored.
   */
  functionId: string;
  /** Handed to the function, typed by its entry in `WatchFunctionParamMap`. */
  params?: object;
  /** Conditions on the event's data; the function runs when they all hold. */
  onParam?: WatchActionCondition | WatchActionCondition[];
  /**
   * Permission id the caller must hold, else the page layout leaves the watch
   * out. Not checked on a page that serves every component to its callers
   * (`publicAccess`, `authOnly` or `noComponentPermissions`).
   */
  requirePermission?: string;
}

/** What a watch hands its function, and when the function runs. */
export interface WatchOptions<F extends string> {
  /** Handed to the function, typed by its entry in `WatchFunctionParamMap`. */
  params?: WatchFunctionParams<F>;
  /** Conditions on the event's data; the function runs when they all hold. */
  onParam?: WatchActionCondition | WatchActionCondition[];
  /**
   * Permission id the caller must hold, else the page layout leaves the watch
   * out. Not checked on a page that serves every component to its callers
   * (`publicAccess`, `authOnly` or `noComponentPermissions`).
   */
  requirePermission?: string;
}
