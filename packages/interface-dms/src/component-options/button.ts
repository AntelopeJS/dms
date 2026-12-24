import type { ButtonPermission, ComponentFilterContext } from "../component";
import type { MaybePromise } from "../types";
import type { Tone } from "../tones";
import type { ActionTarget, ActionTargetSerialized } from "./action-target";
import type { ActionConfirm, ActionConfirmSerialized } from "./confirm-dialog";

/** How a button is drawn: a variant of Nuxt UI's `UButton`, except `subtle`. */
export enum ButtonVariant {
  solid = "solid",
  outline = "outline",
  soft = "soft",
  ghost = "ghost",
  link = "link",
}

/** The `color` of a button or an action: one of the semantic tones. */
export type ButtonColor = Tone;

/** Where a table's button is drawn: its toolbar, or its page's header. */
export type ButtonPlacement = "toolbar" | "header";

/** Why a button cannot be pressed right now. */
export interface CustomButtonUnavailability {
  /**
   * Shown next to the disabled button: what blocks it, and how to lift the
   * block when the user can. A `$`-prefixed value resolves as an i18n key.
   */
  reason: string;
}

/**
 * The button is left out of what a request is served, as if its permission
 * were missing: for a button that makes no sense in the current scope (an
 * "Add key" on a read-only workspace), where a disabled one would only be
 * noise.
 */
export interface CustomButtonHidden {
  hidden: true;
}

/**
 * Decides, per request, whether a button can be pressed. Runs server-side while
 * the page layout is filtered, so the button reaches the client already
 * disabled, or not at all. Returning `undefined` leaves it enabled,
 * `{ reason }` disables it with that reason, and `{ hidden: true }` leaves it
 * out. A function that throws leaves the button enabled, and the DMS logs the
 * error.
 *
 * In a page header, `context.query` holds the query of the page URL and
 * `context.params` its route parameters (`:id`), and the header asks again
 * whenever that query changes: a button can depend on the record `?id=` or
 * `/:id` names, and hide itself when that record does not exist. A table's
 * toolbar button gets neither.
 *
 * It only shapes the UI: whatever the button triggers must still refuse the
 * operation on its own.
 */
export type CustomButtonAvailability = (
  context: ComponentFilterContext,
) => MaybePromise<CustomButtonUnavailability | CustomButtonHidden | undefined>;

/** A button a module adds to a table's toolbar or to a page's header. */
export interface CustomButton {
  /**
   * Names the button so a quick action can press it (`type: "button"`); the
   * action then inherits the button's `permission`. Unique within its table.
   */
  id?: string;
  /**
   * `$`-prefixed: an i18n key. In a page header, a button with a `quickAction`
   * target and an empty label takes the quick action's name.
   */
  label: string;
  /**
   * Drawn before the label. Without it the button has no icon, except in a page
   * header, where a button with a `quickAction` target takes the quick action's
   * icon.
   */
  icon?: string;
  /**
   * Defaults to `outline` in a table's toolbar. In a page header, defaults to
   * `outline` for a `neutral` button and to `solid` for any other color.
   */
  variant?: ButtonVariant;
  /** Defaults to `neutral`. */
  color?: ButtonColor;
  /** What a press does: opens a page, calls a route… */
  target: ActionTarget;
  /** Asked before the button's target runs: a fixed dialog, or `{ from }`. */
  confirm?: ActionConfirm;
  /**
   * Gate the button behind a permission: one of the owning table's actions by
   * name (e.g. `"add"`) — in a page header
   * (`DefaultLayout({ headerActions })`), an action of the page, relative to
   * its permission id — or an `Action` of any component (e.g. another table's
   * `add`). The button is stripped from the served options when the caller
   * lacks the permission, and for everyone when the DMS cannot resolve it to an
   * id, as for an action of a page that never registered.
   */
  permission?: ButtonPermission;
  /** Absolute permission id the button requires; wins over `permission`. */
  permissionId?: string;
  /**
   * Disables the button for a request it answers with a reason, or leaves it
   * out for one it answers `{ hidden: true }`. A button the caller lacks the
   * permission for is stripped before this runs.
   */
  availability?: CustomButtonAvailability;
  /**
   * Where the button is drawn: in the table's toolbar (the default), or in
   * the header of the page carrying the table, which the server adds it to —
   * the table still runs it. Either way a quick action can press it by `id`.
   */
  placement?: ButtonPlacement;
}

/**
 * A custom button as it reaches the client. One the caller lacks the
 * permission for, or its `availability` hides, is left out.
 */
export interface CustomButtonSerialized extends Omit<
  CustomButton,
  "target" | "permission" | "permissionId" | "availability" | "confirm"
> {
  target: ActionTargetSerialized;
  /** Asked before the button's target runs: a fixed dialog, or `{ from }`. */
  confirm?: ActionConfirmSerialized;
  /** Set when the button's `availability` refused this request. */
  disabled?: boolean;
  /** The reason `availability` gave, shown next to the disabled button. */
  disabledReason?: string;
}
