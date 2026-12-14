import {
  DOCK_CARD_DEFAULT_HEIGHT,
  type MockupDock,
  type MockupDockState,
  type MockupDockWidget,
  type MockupDockWidgetState,
  type MockupIssue,
  type MockupName,
  type MockupPopover,
  type MockupPopoverState,
  type MockupTopBar,
  type MockupTopBarAction,
  type MockupTopBarActionState,
  type MockupTopBarState,
  POPOVER_DEFAULT_HEIGHT,
} from "./model";
import { linkTo, type PageGraph, pageLinkTarget } from "./page-links";
import type { SketchDrawn } from "./sketch";
import { drawSketch } from "./sketch-draw";

/** What the chrome compiles against: the mockup, the pages a link may name, the issues and the reader of each sketch drawn. */
export interface ChromeScope {
  name: MockupName;
  graph: PageGraph;
  issues: MockupIssue[];
  read: SketchDrawn;
}

/** The popover the viewer draws for `popover`, its markup checked and its height set. */
function compilePopover(
  popover: MockupPopover,
  pointer: string,
  noun: string,
  scope: ChromeScope,
): MockupPopoverState {
  const drawn = drawSketch(popover, pointer, noun, scope.issues, scope.read);
  return {
    html: drawn.html,
    ...(drawn.css !== undefined && { css: drawn.css }),
    height: popover.height ?? POPOVER_DEFAULT_HEIGHT,
  };
}

/**
 * The id of the page `action`'s target opens, reported at `pointer` when the
 * spec has no such page ({@link linkTo}); the viewer then opens its first page.
 */
function targetPage(
  action: MockupTopBarAction,
  pointer: string,
  scope: ChromeScope,
): string | undefined {
  const page = pageLinkTarget(action.target?.url);
  if (page === undefined) return undefined;
  linkTo(
    {
      name: scope.name,
      pageId: "",
      issues: scope.issues,
      pages: scope.graph,
      links: new Set(),
    },
    page,
    `${pointer}/target/url`,
  );
  return page;
}

function compileAction(
  action: MockupTopBarAction,
  pointer: string,
  scope: ChromeScope,
): MockupTopBarActionState {
  const state: MockupTopBarActionState = {
    id: action.id,
    icon: action.icon,
    label: action.label,
  };
  if (action.badge !== undefined) state.badge = action.badge;
  const page = targetPage(action, pointer, scope);
  if (page !== undefined) state.page = page;
  if (action.popover) {
    state.popover = compilePopover(
      action.popover,
      `${pointer}/popover`,
      "top bar popover",
      scope,
    );
  }
  return state;
}

/** The spec's top bar actions as the viewer draws them, with their issues in `scope`. */
export function compileTopBar(
  topBar: MockupTopBar,
  scope: ChromeScope,
): MockupTopBarState {
  return {
    actions: topBar.actions.map((action, index) =>
      compileAction(action, `/topBar/actions/${index}`, scope),
    ),
  };
}

function compileDockWidget(
  widget: MockupDockWidget,
  pointer: string,
  scope: ChromeScope,
): MockupDockWidgetState {
  const drawn = drawSketch(
    widget,
    pointer,
    "dock widget",
    scope.issues,
    scope.read,
  );
  const state: MockupDockWidgetState = {
    id: widget.id,
    icon: widget.icon,
    label: widget.label,
    html: drawn.html,
    height: widget.height ?? DOCK_CARD_DEFAULT_HEIGHT,
  };
  if (widget.badge !== undefined) state.badge = widget.badge;
  if (drawn.css !== undefined) state.css = drawn.css;
  if (widget.popover) {
    state.popover = compilePopover(
      widget.popover,
      `${pointer}/popover`,
      "dock popover",
      scope,
    );
  }
  return state;
}

/** The spec's dock widgets as the viewer draws them, with their issues in `scope`. */
export function compileDock(
  dock: MockupDock,
  scope: ChromeScope,
): MockupDockState {
  return {
    widgets: dock.widgets.map((widget, index) =>
      compileDockWidget(widget, `/dock/widgets/${index}`, scope),
    ),
  };
}
