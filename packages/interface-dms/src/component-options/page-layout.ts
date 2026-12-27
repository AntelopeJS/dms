import type { ComponentFilterContext, ComponentInfo } from "../component";
import {
  confirmBlock,
  serializeActionConfirm,
} from "./internal/confirm-dialog";
import { serializeActionTarget, targetBlock } from "./internal/action-target";
import type { CustomButton } from "./button";
import type {
  DefaultLayoutSerializedOptions,
  PageHeaderButtonDeclared,
} from "./internal/page-layout";

/**
 * A button of the page header: a `CustomButton` that may say where it goes.
 * Without an `id`, it takes its place among the layout's buttons (`header-0`).
 */
export interface PageHeaderButton extends CustomButton {
  /**
   * Place among the header's buttons, smallest first; defaults to `0`. The
   * header sorts the buttons the layout serves and the actions a Vue
   * component of the page adds (`usePageHeaderActions(render, { order })`)
   * together; at an equal order the served buttons come first, in the order
   * declared. A table view's buttons placed in the header (`placement:
   * "header"`) take `0`.
   */
  order?: number;
  /**
   * The button acts on the record the page shows (the layout's `record`): it
   * is left out of a page whose record was not found. A target naming
   * `{{record.X}}` implies it: in its `url`, an `api` target's `redirect`, or
   * the options of the component a `drawer`, `modal` or `sidePanel` opens.
   */
  requiresRecord?: boolean;
  /**
   * The blocks the button reloads once it changed something, by the name each
   * took with `.refreshName()`. Without it, every block of the page reloads.
   */
  refreshBlocks?: string | string[];
}

/**
 * Reads the record a page shows, each time its layout is served: the page
 * URL names it (`context.params`, `context.query`), for the caller
 * (`context.user`, `context.tenantId`). Answers `undefined` when there is
 * none to show (not found, not the caller's). A throw is logged, and the page
 * is served without the buttons acting on the record. It runs for everyone who
 * can open the page, a visitor of a `publicAccess` page included, and the page
 * URL is the caller's: the loader checks that the record is theirs to read.
 *
 * @example ({ params }) => GetModel(SiteModel).get(params?.id ?? "")
 */
export type PageRecordLoader = (
  context: ComponentFilterContext,
) => (object & { then?: never }) | undefined | PromiseLike<object | undefined>;

export interface DefaultLayoutOptions {
  /**
   * Content spans the whole panel. Defaults to `true`: dashboard pages are
   * full-width unless they opt out. Set to `false` for pages that only hold a
   * form, where a constrained column stays readable.
   */
  fullWidth?: boolean;
  /**
   * Leave out the page header: the title, the description and the header
   * buttons. Defaults to `false`.
   */
  hideHeader?: boolean;
  /**
   * The page fills the height of the dashboard panel instead of growing with
   * its content, for a page built around one tool that scrolls inside itself:
   * a file explorer, a data grid, a canvas. The page header keeps its height
   * and the last component of the page takes the rest: give its root
   * `flex-1 min-h-0` and let an element inside it scroll. The page stops
   * shrinking at a minimum height, below which the panel scrolls again (30rem
   * at the default spacing, the page header included). Defaults to `false`.
   */
  fillHeight?: boolean;
  /**
   * Buttons right of the page title, in order: the same buttons as a table's
   * toolbar — a link (`page` or `external` target), a quick action
   * (`quickAction`), a drawer, a modal, an API call or an export, with their
   * confirmation and availability. A string `permission` names an action of
   * the page, relative to its permission id; `permissionId` is an absolute
   * one. A table view's own buttons join them with `placement: "header"`.
   * An `availability` disables a button for one request, or hides it.
   *
   * When a button has an `availability` or the layout reads a `record`, the
   * header asks for its buttons again each time the query or the route
   * parameters of the page URL change, and after a write refreshes the page.
   */
  headerActions?: PageHeaderButton[];
  /**
   * The record the page shows, read on the server with the layout: the
   * header buttons acting on it (`requiresRecord`, or a `{{record.X}}` in
   * their target) are left out without it, and every `availability` of the
   * page reads it as `context.record`. A drawer, modal or side panel's
   * component options take `{{record.X}}`, and the block it opens receives
   * the page's route parameters (`{{params.X}}`).
   *
   * A `{{record.X}}` is percent-encoded in a URL and in an option named `to`,
   * `href` or ending in `url`, and written as it is anywhere else. One naming a
   * field that holds no string or number is left as written.
   *
   * The page reads the record again on each event of its realtime topics. Once
   * a record it showed is gone, a toast says so and the page opens its
   * `MenuOptions.parent`. Without one the user can open, it stays. A record is
   * gone when the loader answers `undefined`, not when it throws.
   */
  record?: PageRecordLoader;
}

const HEADER_BUTTON_ID_PREFIX = "header-";

function declareHeaderButton(
  button: PageHeaderButton,
  index: number,
): PageHeaderButtonDeclared {
  const { id, target, confirm, placement: _placement, ...rest } = button;
  const declared: PageHeaderButtonDeclared = {
    ...rest,
    id: id ?? `${HEADER_BUTTON_ID_PREFIX}${index}`,
    target: serializeActionTarget(target),
  };
  if (confirm) declared.confirm = serializeActionConfirm(confirm);
  const opens = targetBlock(target);
  if (opens) declared.opens = opens;
  const draws = confirmBlock(confirm);
  if (draws) declared.confirmBlock = draws;
  return declared;
}

function dashboardLayout(
  componentName: string,
  options: DefaultLayoutOptions,
): ComponentInfo {
  const { headerActions, ...rest } = options;
  const layoutOptions: DefaultLayoutSerializedOptions = rest;
  if (headerActions) {
    layoutOptions.headerActions = headerActions.map(declareHeaderButton);
  }
  return { componentName, options: layoutOptions };
}

/**
 * Standard dashboard frame: the menu, the top bar and the page header, around
 * content that spans the whole panel. A page gets it when neither it nor an
 * entry above it declares a layout.
 */
export function DefaultLayout(options?: DefaultLayoutOptions): ComponentInfo {
  return dashboardLayout("dms-default-layout", {
    fullWidth: true,
    ...options,
  });
}

/**
 * Standard dashboard frame for a page that holds nothing but a form: keeps the
 * constrained, readable content column instead of the full-width default. The
 * form pages a table view generates use it, unless an entry above them declares
 * a layout.
 */
export function FormPageLayout(
  options?: Omit<DefaultLayoutOptions, "fullWidth">,
): ComponentInfo {
  return DefaultLayout({ ...options, fullWidth: false });
}

/**
 * Dashboard frame of the settings area: the settings navigation next to the
 * page, in the one column width every settings page shares. Declared by
 * `settingsCategory`, so its pages and sub-categories get it without naming
 * it; a settings page declared with a layout of its own opts out.
 */
export function SettingsLayout(
  options?: Omit<DefaultLayoutOptions, "fullWidth">,
): ComponentInfo {
  return dashboardLayout("dms-settings-layout", { ...options });
}

export interface EmptyLayoutOptions {
  /**
   * Leave out the logo above the page and the light or dark theme toggle
   * beside it, so the page starts at the top of the window. Defaults to
   * `false`.
   */
  hideBrand?: boolean;
  /**
   * Leave out the footer under the page: the copyright, the footer links and
   * the language switcher. Defaults to `false`.
   */
  hideFooter?: boolean;
  /**
   * The page fills the height of the window instead of growing with its
   * content, as `DefaultLayout({ fillHeight })` fills the dashboard panel:
   * the logo and the footer keep their height and the last component of the
   * page takes the rest. Give its root `flex-1 min-h-0` and let an element
   * inside it scroll. The page stops shrinking at a minimum height, below
   * which the window scrolls again (30rem at the default spacing, not counting
   * the logo and the footer). Defaults to `false`.
   */
  fillHeight?: boolean;
}

/**
 * A page without the dashboard frame: no sidebar and no top bar, the app logo
 * and a theme toggle above the page and the footer under it. The sign-in and
 * onboarding pages use it; with `hideBrand`, `hideFooter` and `fillHeight` it
 * frames a full-screen page, such as a kiosk or a wall screen.
 */
export function EmptyLayout(options?: EmptyLayoutOptions): ComponentInfo {
  return {
    componentName: "dms-empty-layout",
    options: { ...options },
  };
}
