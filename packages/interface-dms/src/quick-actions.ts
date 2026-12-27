import type { ControllerClass } from "@antelopejs/interface-api";
import { RegisteringProxy } from "@antelopejs/interface-core";
import type { ComponentTargetInput } from "./component";

/** A heading quick actions are listed under, left out while it has none. */
export interface QuickActionCategoryInfo {
  /** Unique; a second category under the same id is ignored. */
  id: string;
  /** Accepts a `$` i18n key. */
  displayName: string;
  /** Sent to the browser, where neither list of quick actions draws it. */
  icon?: string;
  /** Rank among the categories, lowest first; `0` when absent. */
  order?: number;
}

/**
 * The page a quick action belongs to.
 *
 * Access follows that page — its permission, and the tenant access gate with
 * its `bypassTenantAccessGate` flag — so an action can never offer what its
 * page refuses. The route the client navigates to is derived from it, which is
 * also why the page is a controller class rather than a slug: nothing to keep
 * in sync, and a renamed page cannot leave a stale link behind.
 */
export interface QuickActionPageTarget {
  /** Must be registered, else the action is left out and a warning is logged. */
  page: ControllerClass;
}

/**
 * What a quick action does, by `type`:
 *
 * - `navigate` opens the page, with `query` in its URL.
 * - `openForm` opens the page and the creation form of one of its tables. It is
 *   listed only for a caller holding the table's `add` permission.
 * - `button` opens the page and presses one of its buttons.
 * - `event` stays on the current page and dispatches a `CustomEvent` on
 *   `window`; its `page` only decides who is offered the action.
 */
export type QuickActionTarget =
  | (QuickActionPageTarget & {
      type: "navigate";
      /** Query parameters added to the page's URL. */
      query?: Record<string, string>;
    })
  | (QuickActionPageTarget & {
      type: "openForm";
      /**
       * Which table view to open the creation form of. Required once the page
       * mounts more than one component that can create a row — the action is
       * not served, with a warning, while the choice stays ambiguous. Use
       * `MyPage.content.targetChild("table")` for a nested table view.
       */
      component?: ComponentTargetInput;
    })
  | (QuickActionPageTarget & {
      type: "button";
      /**
       * The `id` of the button to press — a table view's `customButtons[].id`.
       * The action opens what the button opens, and is listed only for a
       * caller the button's own `permission` admits: it declares none of its
       * own, so the two cannot drift apart.
       */
      button: string;
      /**
       * Which component carries the button. Required once several components
       * of the page declare that button id — the action is not served, with a
       * warning, while the choice stays ambiguous.
       */
      component?: ComponentTargetInput;
    })
  | (QuickActionPageTarget & {
      type: "event";
      /** Type of the `CustomEvent`, which a listener on `window` names. */
      name: string;
      /** The event's `detail`. It reaches the browser as JSON. */
      payload?: unknown;
    });

/**
 * An action of the command palette and of the header's quick actions menu,
 * served to the callers its `target` admits.
 */
export interface QuickActionInfo {
  /**
   * Unique in its category; a second action under the same id is ignored. A
   * header button's `quickAction` target names it, alone or as `category:id`.
   */
  id: string;
  /** What `QuickActionCategory` returned. */
  category: QuickActionCategoryInfo;
  /** Accepts a `$` i18n key. */
  displayName: string;
  icon: string;
  /** Rank in its category, lowest first; `0` when absent. */
  order?: number;
  target: QuickActionTarget;
}

/** @internal */
export namespace internal {
  export const RegisterQuickActionCategory = new RegisteringProxy<
    (info: QuickActionCategoryInfo) => void
  >();
  export const RegisterQuickAction = new RegisteringProxy<
    (info: QuickActionInfo) => void
  >();
}

/**
 * Registers a category of quick actions. Pass the result as the `category` of
 * its actions.
 */
export function QuickActionCategory(
  id: string,
  info: Omit<QuickActionCategoryInfo, "id">,
): QuickActionCategoryInfo {
  const categoryInfo: QuickActionCategoryInfo = { id, ...info };
  internal.RegisterQuickActionCategory.register(categoryInfo);
  return categoryInfo;
}

/**
 * Registers a quick action. Declare it in a file the module imports, next to
 * the page it targets.
 *
 * It has no permission of its own: the caller needs access to the target page,
 * and to the table or the button the target names.
 *
 * @throws Error when its category is not registered
 */
export function QuickAction(
  id: string,
  info: Omit<QuickActionInfo, "id">,
): QuickActionInfo {
  const actionInfo: QuickActionInfo = { id, ...info };
  internal.RegisterQuickAction.register(actionInfo);
  return actionInfo;
}
