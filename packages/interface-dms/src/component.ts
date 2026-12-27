import type { ComponentMetadata } from "./component-anatomy";
import type { ComponentFilter } from "./component-filter";
import {
  type ComponentAnchor,
  type ComponentPlacement,
  DEFAULT_PLACEMENT,
} from "./component-placement";
import type { WatchAction, WatchOptions } from "./watch-actions";
import {
  appendChild,
  builderInfo,
  initialInfo,
  mergeBuilderOptions,
  setButton,
  warnUnknownChild,
} from "./internal/component-builder";
import { ownEntry } from "./internal/own-entry";
import {
  applyWatchFilter,
  type WatchFilter,
} from "./internal/component-watch-filter";
import {
  actionComponents,
  actionPermissionId,
  componentPermissionId,
  resolveButtonPermissionId as resolvePermissionId,
  toActionPermission,
} from "./internal/component-permissions";
import {
  normalizeComponentAnchor,
  serializeInfoSync,
  serializedInfo,
} from "./internal/component-serialization";
import {
  appendChildWatch,
  buildWatchAction,
  chainFilters,
  createFilterChain,
  mergeWatchesIntoOptions,
  spliceChildWatches,
  stripWatchActions,
} from "./internal/component-watches";
import type { Permission } from "./permissions";
import type { CreatedPage, MaybePromise } from "./types";
import { brandClass } from "./utils/internal/brand";
import type {
  ActionDefinition,
  ButtonPermission,
  ComponentButton,
  NavBadgeSource,
  ComponentInfoSerialized,
  BaseComponentChild,
  ComponentInfoPromise,
} from "./component-parts";

export type * from "./component-parts";

/**
 * A capability of a component with its own permission, such as "add a row" or
 * "export". `ComponentBuilder.action` creates it. A page's `permission` and
 * `AuthUserWithPermission` accept one.
 */
export class Action {
  constructor(
    public readonly id: string,
    public readonly definition: ActionDefinition,
    component: Component,
  ) {
    actionComponents.set(this, component);
  }

  private get componentPermissionId(): string | undefined {
    return componentPermissionId(this, getPermissionIdRef);
  }

  /**
   * The component's permission id followed by `.<id>`. Undefined until a page
   * holding the component registers, so read it from `onCreated` or later.
   */
  get permissionId(): string | undefined {
    return actionPermissionId(this, this.componentPermissionId);
  }

  /** The permission to register, undefined while `permissionId` is. */
  toPermission(): Permission | undefined {
    return toActionPermission(this, this.componentPermissionId);
  }
}

/**
 * Whether `value` is an {@link Action}, including one built by another copy of this package,
 * where `instanceof` answers false.
 */
export const IsAction = brandClass(Action, "Action");

/**
 * Resolves the permission id of a component. The page module sets `get`. A
 * module reads `Action.permissionId` or `GetPermissionId` instead.
 */
export const getPermissionIdRef = {
  get(_component: Component): string | undefined {
    return undefined;
  },
};

/**
 * The permission id `permission` stands for on the component whose own
 * permission id is `componentPermissionId`. Undefined when it cannot be
 * resolved — a component on a page that never registered — which every caller
 * treats as refused.
 */
export function resolveButtonPermissionId(
  permission: ButtonPermission,
  componentPermissionId: string | undefined,
): string | undefined {
  return resolvePermissionId(permission, componentPermissionId);
}

/**
 * Events a frontend component sends once it calls
 * `useComponentEvent(componentId)`, as the DMS forms, tables, charts and cards
 * do. Name one as the `event` of a watch, or in the `on` of a page setup
 * function.
 */
export namespace ComponentEvents {
  /** Sent once the component is mounted. */
  export const LOAD = "DmsComponent.Load";
  /** Sent just before the component unmounts. */
  export const UNLOAD = "DmsComponent.Unload";
}

/** A component position below one of a page's static root components. */
export class ComponentTarget {
  constructor(
    public readonly root: Component,
    public readonly path: readonly string[],
  ) {}
}

export type { ComponentMetadata } from "./component-anatomy";
export type {
  ComponentFilter,
  ComponentFilterContext,
} from "./component-filter";
export * from "./component-placement";
export type { WatchOptions } from "./watch-actions";

/**
 * A component of a page: what the frontend draws, with its actions, its
 * placement and its per-request filter. {@link ComponentBuilder} builds one
 * step by step. Use this class when the {@link ComponentInfo} already exists.
 */
export class Component<T = unknown> {
  protected _componentInfo: ComponentInfoPromise<T>;
  protected _metadata: ComponentMetadata;
  protected _onPageCreated?: (page: CreatedPage) => void;
  protected _onFilter?: ComponentFilter<any>;
  protected _actions: Record<string, Action> = {};
  protected _buttons: Record<string, ComponentButton> = {};
  protected _navBadges: NavBadgeSource[] = [];
  protected _placement?: ComponentPlacement;

  /** @internal The counts the component publishes as navigation badges. */
  get navBadgeSources(): readonly NavBadgeSource[] {
    return this._navBadges;
  }

  get actions(): Record<string, Action> {
    return this._actions;
  }

  getAction(id: string): Action | undefined {
    return ownEntry(this._actions, id);
  }

  getButton(id: string): ComponentButton | undefined {
    return ownEntry(this._buttons, id);
  }

  /** See {@link resolveButtonPermissionId}, resolved against this component. */
  resolveButtonPermissionId(permission: ButtonPermission): string | undefined {
    return resolveButtonPermissionId(permission, getPermissionIdRef.get(this));
  }

  constructor(
    componentInfo: ComponentInfoPromise<T>,
    metadata: ComponentMetadata,
    onPageCreated?: (page: CreatedPage) => void,
  ) {
    this._componentInfo = componentInfo;
    this._metadata = metadata;
    this._onPageCreated = onPageCreated;
  }

  get componentInfo(): ComponentInfoPromise<T> {
    return this._componentInfo;
  }

  get metadata(): ComponentMetadata {
    return this._metadata;
  }

  get onPageCreated() {
    return this._onPageCreated;
  }

  /**
   * The filter run for each request, once the caller has the component's own
   * permission.
   */
  get onFilterCallback() {
    return this._onFilter;
  }

  /** Undefined until `before`, `after` or `order` is called. */
  get placement(): ComponentPlacement | undefined {
    return this._placement;
  }

  private setPlacement(placement: Partial<ComponentPlacement>): this {
    this._placement = {
      ...DEFAULT_PLACEMENT,
      ...this._placement,
      ...placement,
    };
    return this;
  }

  /**
   * Inject this component just above `anchor` on the extended page. The anchor
   * is the target page's own static field name -- `"table"` -- or the dotted
   * path to a nested position -- `"content.tasks"`. Only meaningful on a
   * component declared inside a `@RegisterPageExtension` class.
   */
  before(anchor: ComponentAnchor): this {
    return this.setPlacement({
      side: "before",
      anchor: normalizeComponentAnchor(anchor),
    });
  }

  /** Inject this component just below `anchor`. See {@link Component.before}. */
  after(anchor: ComponentAnchor): this {
    return this.setPlacement({
      side: "after",
      anchor: normalizeComponentAnchor(anchor),
    });
  }

  /**
   * Target a nested position by the child ids leading to it.
   *
   * @example `MyPage.content.targetChild("panel", "table")`
   */
  targetChild(...path: string[]): ComponentTarget {
    return new ComponentTarget(this, path);
  }

  /**
   * Break the tie when several components land at the same spot: lower `order`
   * comes first, and equal orders fall back to the extension class name then to
   * declaration order, so the result never depends on module start order.
   * Defaults to 0.
   */
  order(value: number): this {
    return this.setPlacement({ order: value });
  }

  async serialize(): Promise<ComponentInfoSerialized<T>> {
    const componentInfo = await this.componentInfo;
    return serializedInfo(componentInfo, componentInfo.options);
  }

  /**
   * What `serialize()` answers, without a promise.
   *
   * @throws TypeError when the info of the component or of a child is a promise
   */
  serializeSync(): ComponentInfoSerialized<T> {
    return serializeInfoSync(this.componentInfo);
  }
}

/**
 * Builds a {@link Component} step by step. Assign it to a static field of a
 * page class, which `@RegisterPage()` reads.
 *
 * @example
 * new ComponentBuilder<CounterOptions>("acme-counter")
 *   .options({ title: "Orders", fetchUrl: "/api/orders/count" })
 *   .meta({ name: "Orders", icon: "i-ph-hash" });
 */
export class ComponentBuilder<T = unknown> extends Component<T> {
  private readonly _componentName: string;
  private _options?: T;
  private _refreshName?: string;
  private _children: BaseComponentChild[] = [];
  private _watches: WatchAction[] = [];
  private _childWatches = new Map<string, WatchAction[]>();
  private _watchFilter?: WatchFilter;
  private readonly _blockCreated: ((page: CreatedPage) => void)[] = [];
  private readonly _blockFilters: ComponentFilter<T>[] = [];
  private _userOnFilter?: ComponentFilter<T>;
  private _optionTransforms: Array<
    (options: T | undefined) => MaybePromise<T | undefined>
  > = [];

  /**
   * @param componentName Name the frontend registers the component under; also
   * its name in the roles editor until `meta()` sets one
   */
  constructor(componentName: string) {
    super(initialInfo<T>(componentName), { name: componentName });
    this._componentName = componentName;
  }

  override get componentInfo(): ComponentInfoPromise<T> {
    return builderInfo(
      this._componentName,
      this.mergeWatchesIntoOptions(this._options, this._watches),
      () => this._children,
      this._refreshName,
    );
  }

  /**
   * Names the block, so a refresh can reload it and leave the rest of the
   * page alone: `BlockFunctions.REFRESH_PAGE` with `params: { blocks }`, a
   * page header button's `refreshBlocks`, or `refreshPageBlocks(blocks)` in a
   * frontend component. Blocks sharing a name reload together. The name goes
   * on the block that reads a route, not on a container around it; a
   * `CustomComponent` answers to it once it calls `usePageLiveRefresh`.
   *
   * @example KpiCard({ fetchUrl: "/api/sales/total" }).refreshName("totals")
   */
  refreshName(name: string): this {
    this._refreshName = name;
    return this;
  }

  /**
   * Sets the options, replacing the ones set before.
   *
   * Caller-supplied `watchActions` is stripped: watches are declared through
   * `.watch()`/`.watchOn()` only; the options field is the internal transport
   * the builder fills at serialization time.
   */
  options(opts?: T): this {
    this._options = this.stripWatchActions(opts);
    return this;
  }

  /**
   * Merges `opts` over the options, one level deep. Logs a warning and changes
   * nothing when no options are set.
   */
  mergeOptions(opts: Partial<T>): this {
    mergeBuilderOptions(
      () => this._options,
      (value) => {
        this._options = value;
      },
      () => this.stripWatchActions(opts),
    );
    return this;
  }

  private stripWatchActions<O>(opts: O): O {
    return stripWatchActions(opts);
  }

  /**
   * Append a child whose permission id extends this position with `id`.
   * Reusing one component instance registers every position, while APIs that
   * accept the instance itself resolve its first registered position.
   *
   * A repeated `id` logs a warning and keeps both children. A child whose `id`
   * is also one of this component's actions is never served.
   *
   * @param metadata Its `slot`, and any key the parent reads on the child, such
   * as a column span; every key is kept on the serialized child
   */
  child<C>(
    id: string,
    component: Component<C>,
    // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Published child metadata accepts arbitrary keys which are forwarded during serialization.
    metadata?: { slot?: string; [key: string]: unknown },
  ): this {
    appendChild(
      () => this._children,
      () => this._metadata.name,
      {
        id,
        component,
        metadata,
      },
    );
    return this;
  }

  /**
   * Merges `meta` over the component's metadata: its name, description and icon
   * in the roles editor, and its place in the mockup's design system.
   */
  meta(meta: Partial<ComponentMetadata>): this {
    this._metadata = { ...this._metadata, ...meta };
    return this;
  }

  /**
   * Runs `callback` once each time a page holding the component registers, when
   * its permission ids exist. A second call replaces the first callback. What a
   * built-in block does on creation, such as binding its topics, runs before it.
   *
   * A throw fails the page for a component the page declares itself. For a
   * nested one it is logged, unless it is a `PageDeclarationConflictError`.
   */
  onCreated(callback: (page: CreatedPage) => void): this {
    this._onPageCreated = callback;
    return this;
  }

  /**
   * Finalizes the options once, in `serialize()`, when the page holding the
   * component registers, for work that does not depend on the request, such
   * as signing an upload token or precomputing a schema. {@link onFilter} runs
   * per request. Transforms compose in registration order, receive the current
   * options and return the new ones.
   *
   * `serializeSync()`, which embeds a component in another's options, skips
   * transforms. The host's transform finalizes what it embeds.
   */
  transformOptions(
    transform: (options: T | undefined) => MaybePromise<T | undefined>,
  ): this {
    this._optionTransforms.push(transform);
    return this;
  }

  /**
   * Sets the component's one module filter. A second call replaces the first.
   * A built-in block's own filters, such as the `edit` grant of a `Matrix` or
   * `Calendar`, run before it.
   *
   * A block that a drawer, a modal or a side panel opens, or that a built-in
   * block's options embed, such as a table's card, runs its filter too. While
   * no page mounts it, its `permissionId` is the one of the first page or block
   * to open or embed it.
   */
  onFilter(callback: ComponentFilter<T>): this {
    this._userOnFilter = callback;
    this.installFilterChain();
    return this;
  }

  /**
   * Adds a module filter after the component's own filters: a built-in block's
   * (such as the `edit` grant of a `Matrix` or `Calendar`) and the one an
   * earlier `onFilter` or `chainFilter` set. It receives the options they
   * returned, so it cannot drop a grant. Each filter runs once, in the order
   * added. A later `onFilter` replaces every filter added this way; the block's
   * own filters stay.
   */
  chainFilter(callback: ComponentFilter<T>): this {
    const previous = this._userOnFilter;
    return this.onFilter(
      previous ? chainFilters(this, [previous, callback]) : callback,
    );
  }

  /** @internal A built-in block's own creation step, which runs before `onCreated`'s. */
  blockCreated(callback: (page: CreatedPage) => void): this {
    this._blockCreated.push(callback);
    return this;
  }

  override get onPageCreated() {
    const own = this._onPageCreated;
    const steps = own ? [...this._blockCreated, own] : this._blockCreated;
    if (steps.length === 0) return undefined;
    return (page: CreatedPage): void => {
      for (const step of steps) step(page);
    };
  }

  /** @internal A built-in block's own filter, which runs before `onFilter`'s. */
  blockFilter(callback: ComponentFilter<T>): this {
    this._blockFilters.push(callback);
    this.installFilterChain();
    return this;
  }

  /**
   * Runs the frontend function registered as `functionId` each time this
   * component sends `event`. See {@link WatchAction.functionId}.
   */
  watch<F extends string>(
    event: string,
    functionId: F,
    opts?: WatchOptions<F>,
  ): this {
    this._watches.push(buildWatchAction(event, functionId, opts));
    this.installFilterChain();
    return this;
  }

  /**
   * Declares a watch on the child `childId`, as `watch` on that child would.
   * Call `child()` first; an unknown id logs a warning.
   */
  watchOn<F extends string>(
    childId: string,
    event: string,
    functionId: F,
    opts?: WatchOptions<F>,
  ): this {
    warnUnknownChild(this._children, childId, () => this._metadata.name);
    appendChildWatch(
      () => this._childWatches,
      childId,
      buildWatchAction(event, functionId, opts),
    );
    return this;
  }

  /**
   * Narrows the watches for each request; `callback` returns the ones to keep.
   * It runs after `onFilter`, and not at all when the component has no watch.
   * `requirePermission` then applies to what it returns. A second call replaces
   * the first callback.
   */
  watchFilter(
    callback: (
      permissions: Set<string>,
      watches: WatchAction[],
      permissionId: string,
    ) => MaybePromise<WatchAction[]>,
  ): this {
    this._watchFilter = callback;
    this.installFilterChain();
    return this;
  }

  private installFilterChain(): void {
    this._onFilter = createFilterChain(
      this,
      this._blockFilters,
      () => this._userOnFilter,
      (permissions, options, permissionId) =>
        this.applyWatchFilters(permissions, options, permissionId),
    );
  }

  private async applyWatchFilters<O>(
    permissions: Set<string>,
    options: O,
    permissionId: string,
  ): Promise<O> {
    return applyWatchFilter(
      this,
      this._watchFilter,
      permissions,
      options,
      permissionId,
    );
  }

  /**
   * Declares an {@link Action}, replacing one of the same `id`. Its permission
   * registers with the page.
   *
   * A block no page mounts registers its actions under the page or block that
   * opens or embeds it, and two actions of one id share a grant. If one has
   * the id of a component of the page, the DMS logs an error and no action of
   * the block grants anything. A block that a page extension's component
   * embeds fails the same way, unlogged. Once a page mounts the block, its
   * actions resolve there, and a grant under the first host lapses.
   */
  action(id: string, definition: ActionDefinition): this {
    this._actions[id] = new Action(id, definition, this);
    return this;
  }

  /**
   * Names a button of the component, which a quick action can then press. A
   * repeated `id` logs a warning and replaces the first button.
   */
  button(id: string, info: Omit<ComponentButton, "id">): this {
    setButton(
      () => this._buttons,
      () => this._metadata.name,
      id,
      info,
    );
    return this;
  }

  /**
   * Publishes a count as the navigation badge of a page: the component's own
   * page, or `source.page`. The DMS counts it per caller on each page visit,
   * for the pages the caller can open; a count that throws (a caller
   * who may not read it) or is zero shows no badge, and a page's static
   * `MenuOptions.badge` wins over it. The counts published for one page add
   * up, drawn in the strongest of their tones (error, warning, primary,
   * secondary, success, info, then neutral).
   *
   * @example
   * component.navBadge({
   *   count: async (_ctx, user) => {
   *     const overdue = await countOverdue(user._id);
   *     return { count: overdue, tone: "error" };
   *   },
   * });
   */
  navBadge(source: NavBadgeSource): this {
    this._navBadges.push(source);
    return this;
  }

  private mergeWatchesIntoOptions(
    options: T | undefined,
    watches: WatchAction[],
  ): T | undefined {
    return mergeWatchesIntoOptions(options, watches);
  }

  private spliceChildWatches(
    result: ComponentInfoSerialized<T>,
  ): ComponentInfoSerialized<T> {
    return spliceChildWatches(result, () => this._childWatches);
  }

  private async applyOptionTransforms(
    options: T | undefined,
  ): Promise<T | undefined> {
    let transformed = options;
    for (const transform of this._optionTransforms) {
      transformed = await transform(transformed);
    }
    return transformed;
  }

  override async serialize(): Promise<ComponentInfoSerialized<T>> {
    const componentInfo = await this.componentInfo;
    const options = await this.applyOptionTransforms(componentInfo.options);
    return this.spliceChildWatches(
      await serializedInfo(componentInfo, options),
    );
  }

  override serializeSync(): ComponentInfoSerialized<T> {
    return this.spliceChildWatches(super.serializeSync());
  }
}
