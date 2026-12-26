import type { RequestContext } from "@antelopejs/interface-api";

/** Loaded model before response field selection; treat current as read-only. */
export interface GetGuardArgs<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published generic accepts application-owned models; no concrete row schema belongs to the interface package.
  T extends object = Record<string, unknown>,
> {
  /** Value of the row's `rowIdKey` (`_id` by default). */
  id: string;
  current: T;
}

/**
 * What an edit guard receives. A row that does not exist answers 404 before the
 * guard runs, and a body that is not a JSON object answers 400.
 */
export interface EditGuardArgs<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published generic accepts application-owned models; no concrete row schema belongs to the interface package.
  T extends object = Record<string, unknown>,
> {
  /** Value of the row's `rowIdKey` (`_id` by default). */
  id: string;
  /**
   * The fields the edit writes. The guard may amend it in place (stamp a
   * field, drop one): the route writes the body as the guard leaves it, and
   * validates it as it would the request's.
   */
  body: Partial<T>;
  /** The row as the database holds it before the edit. */
  current: T;
}

/**
 * What a delete, archive or restore guard receives: the rows, and the values
 * of the fields its confirmation asked (`confirm.fields`), such as where to
 * move what the rows take with them. `values` is unset when the request
 * carried no body: no confirmation with fields was answered.
 */
export interface DeleteGuardArgs {
  /**
   * `rowIdKey` values of the rows asked for, the ones the action's `rule` then
   * refuses included.
   */
  ids: string[];
  /** What the confirmation's `fields` hold, by field id. */
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Confirmation fields are application-defined; narrowing this published payload would reject existing guards.
  values?: Record<string, unknown>;
}

/** What an archive or restore guard receives; see {@link DeleteGuardArgs}. */
export interface BulkGuardArgs {
  /**
   * `rowIdKey` values of the rows asked for, the ones the action's `rule` then
   * refuses included.
   */
  ids: string[];
  /** What the confirmation's `fields` hold, by field id. */
  values?: NonNullable<DeleteGuardArgs["values"]>;
}

/**
 * What a `new` guard receives. A body that is not a JSON object answers 400
 * before the guard runs.
 */
export interface NewGuardArgs<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published generic accepts application-owned models; no concrete row schema belongs to the interface package.
  T extends object = Record<string, unknown>,
> {
  /**
   * The row the request creates. The guard may amend it in place (fill a
   * generated number, a default): the route writes the body as the guard
   * leaves it, and validates it as it would the request's.
   */
  body: Partial<T>;
}

/**
 * Work a mutating guard hands back, run once the write it guarded succeeded:
 * the guard knows the row as it was, this knows it was written — a
 * notification comparing the two belongs here. It runs in the same request,
 * on the same instance; a failure is logged and never fails the request, the
 * write being done.
 *
 * `TWritten` lists what it receives. After a `new` or an `edit`, that is
 * `[written]`: the row as stored once the write is done, loaded as the edit
 * guard's `current` is, so a created row comes with its new id. After a
 * `delete`, `archive` or `restore` it receives nothing: the guard already
 * holds the ids.
 */
export type AfterWrite<TWritten extends unknown[] = []> = (
  ...written: TWritten
) => void | Promise<void>;

/**
 * Throws to refuse the action. A mutating guard (`edit`, `delete`, `archive`,
 * `restore`, `new`) may return an {@link AfterWrite}, called with the
 * arguments `TWritten` lists; what `get` returns is ignored. It runs with the
 * data controller instance as `this` (`TController`), so a guard written as a
 * `function` reaches its models.
 */
export type GuardFn<
  TArgs,
  TController = unknown,
  TWritten extends unknown[] = [],
> = (
  this: TController,
  ctx: RequestContext,
  args: TArgs,
) => void | AfterWrite<TWritten> | Promise<void | AfterWrite<TWritten>>;

/**
 * The guards of a table view. `T` is its data controller instance — the type
 * `TableView()` infers from the controller — so it types both the row a
 * guard reads and the `this` it runs with.
 *
 * Every table view over one controller shares its routes, and so the guards of
 * the first one built with any: the guards of a later one are ignored.
 */
export interface TableViewGuards<
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published generic accepts application-owned models; no concrete row schema belongs to the interface package.
  T extends object = Record<string, unknown>,
> {
  /** Runs after view authorization and loading, before response and presence acquisition. Not used by exports. */
  get?: GuardFn<GetGuardArgs<T>, T>;
  /** Runs before the row's `rule` is checked and before the write. */
  edit?: GuardFn<EditGuardArgs<T>, T, [written: T & { _id: string }]>;
  /** Runs once per request, however many rows it deletes. */
  delete?: GuardFn<DeleteGuardArgs, T>;
  /** Runs once per request, however many rows it archives. */
  archive?: GuardFn<BulkGuardArgs, T>;
  /** Runs once per request, however many rows it restores. */
  restore?: GuardFn<BulkGuardArgs, T>;
  /**
   * Runs for a row added by hand, and for each row of an imported file. An
   * import a later row makes fail deletes the rows it created, whose
   * {@link AfterWrite} has run by then.
   */
  new?: GuardFn<NewGuardArgs<T>, T, [written: T & { _id: string }]>;
}
