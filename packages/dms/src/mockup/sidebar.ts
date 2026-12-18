import type {
  MockupIssue,
  MockupSidebar,
  MockupSidebarState,
  MockupSidebarWidget,
  MockupSidebarWidgetState,
} from "./model";
import { SIDEBAR_WIDGET_DEFAULT_HEIGHT } from "./model";
import type { SketchDrawn } from "./sketch";
import { drawSketch } from "./sketch-draw";

/**
 * The widget the viewer draws for `widget`, under the sketch rules: markup
 * or CSS the sketch check refuses is listed at `pointer` and emitted empty,
 * so none of it reaches the frame.
 */
function compileWidget(
  widget: MockupSidebarWidget,
  pointer: string,
  issues: MockupIssue[],
  read: SketchDrawn,
): MockupSidebarWidgetState {
  const drawn = drawSketch(widget, pointer, "sidebar widget", issues, read);
  const state: MockupSidebarWidgetState = {
    id: widget.id,
    html: drawn.html,
    height: widget.height ?? SIDEBAR_WIDGET_DEFAULT_HEIGHT,
  };
  if (widget.title !== undefined) state.title = widget.title;
  if (drawn.css !== undefined) state.css = drawn.css;
  return state;
}

/** What `compileSidebar` adds to the compiled state: the sidebar, or nothing. */
export interface CompiledSidebar {
  sidebar?: MockupSidebarState;
}

/** The spec's sidebar as the viewer draws it, with its issues, under `sidebar`; nothing when it adds no widget and names no workspace. `read` reads each widget drawn. */
export function compileSidebar(
  sidebar: MockupSidebar | undefined,
  issues: MockupIssue[],
  read: SketchDrawn,
): CompiledSidebar {
  const sketches = sidebar?.widgets ?? [];
  if (!sidebar || (sketches.length === 0 && !sidebar.workspace)) return {};
  return {
    sidebar: {
      widgets: sketches.map((widget, index) =>
        compileWidget(widget, `/sidebar/widgets/${index}`, issues, read),
      ),
      ...(sidebar.workspace && { workspace: sidebar.workspace }),
    },
  };
}
