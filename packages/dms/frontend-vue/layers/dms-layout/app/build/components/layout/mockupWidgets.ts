import { markRaw, type Component } from "vue";
import BlockPreviewSketch from "#dms-ui/app/entries/components/block-preview/BlockPreviewSketch";
import MockupWorkspaceSwitcher from "#dms-ui/app/entries/components/block-preview/MockupWorkspaceSwitcher";
import type {
  PreviewModuleWidget,
  PreviewWidgetPosition,
  PreviewWorkspace,
} from "#dms-ui/app/entries/utils/blockPreview";

/** What a module widget's component takes: the workspace its switcher lists, or the sketch it draws. */
type WidgetProps =
  | { workspace: PreviewWorkspace }
  | { sketch: Extract<PreviewModuleWidget, { kind: "sketch" }>["sketch"] };

/** A module's widget as the sidebar draws it: the component, its props, and whether it folds with the sidebar. */
export interface MockupWidgetView {
  id: string;
  component: Component;
  props: WidgetProps;
  /** The component takes `collapsed`, and shows in the icon rail; a widget without it is left out of the rail. */
  isCollapsible: boolean;
}

type WidgetView = Omit<MockupWidgetView, "id">;

/**
 * How each kind of module widget is drawn. The workspace switcher is fed by
 * the sidebar's workspace and draws nothing without one; a sketch is drawn
 * from its own markup.
 */
const WIDGET_VIEWS: Record<
  PreviewModuleWidget["kind"],
  (
    widget: PreviewModuleWidget,
    workspace: PreviewWorkspace | undefined,
  ) => WidgetView | undefined
> = {
  "workspace-switcher": (_widget, workspace) =>
    workspace && {
      component: markRaw(MockupWorkspaceSwitcher),
      props: { workspace },
      isCollapsible: true,
    },
  sketch: (widget) =>
    widget.kind === "sketch"
      ? {
          component: markRaw(BlockPreviewSketch),
          props: { sketch: widget.sketch },
          isCollapsible: false,
        }
      : undefined,
};

/** The views of the module widgets at `position`, in the modules' order. */
export function moduleWidgetViews(
  widgets: readonly PreviewModuleWidget[] | undefined,
  position: PreviewWidgetPosition,
  workspace: PreviewWorkspace | undefined,
): MockupWidgetView[] {
  return (widgets ?? []).flatMap((widget) => {
    if (widget.position !== position) return [];
    const view = WIDGET_VIEWS[widget.kind](widget, workspace);
    return view ? [{ id: widget.id, ...view }] : [];
  });
}
