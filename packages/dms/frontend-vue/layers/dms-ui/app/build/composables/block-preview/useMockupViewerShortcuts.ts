import { computed, onBeforeUnmount, onMounted, type Ref } from "vue";
import type { CanvasZoomControls } from "../../../components/flow-canvas/canvasCamera";
import { isFieldKey } from "../../../components/flow-canvas/canvasKeys";
import {
  isInspectorEscape,
  matchShortcuts,
  type MockupShortcutId,
  type MockupView,
} from "../../utils/mockupShortcuts";
import type { DesignScheme } from "../../utils/designSystem";
import type { MockupMode } from "../../utils/mockupModes";
import type { DesignSystem } from "./useDesignSystem";
import type { MockupEditing } from "./useMockupEditing";
import type { MockupOverview } from "./useMockupOverview";
import type { MockupPanels } from "./useMockupPanels";
import type { MockupPins } from "./useMockupPins";
import type { MockupSpecEditor } from "./useMockupSpec";
import type { MockupVersions } from "./useMockupVersions";
import type { CanvasZoom } from "./useCanvasCamera";
import type { MockupViewerTool } from "./useMockupViewerTool";

interface ViewerShortcutsOptions {
  editor: MockupSpecEditor;
  editing: MockupEditing;
  pins: MockupPins;
  panels: MockupPanels;
  history: MockupVersions;
  overview: MockupOverview;
  isOverview: Readonly<Ref<boolean>>;
  /** Whether the DB explorer is over the canvas: no key reaches the page behind it. */
  isDatabase: Readonly<Ref<boolean>>;
  isReadOnly: Readonly<Ref<boolean>>;
  isPreviewing: Ref<boolean>;
  showsShortcuts: Ref<boolean>;
  /** Opens the search of the mockup's pages, blocks, components, tables and comments. */
  openSearch: () => void;
  /** Chooses the toolbar's Select or Hand tool. */
  chooseTool: (tool: MockupViewerTool) => void;
  /** Closes the page on screen, back to the Overview. */
  closePage: () => void;
  /** Leaves the build page, back to the Overview. */
  closeBuild: () => void;
  /** Closes the floating panel in view, History or Health; false when none is open. */
  closePanel: () => boolean;
  mode: Readonly<Ref<MockupMode>>;
  /** The design system the Design system mode edits, which has its own history. */
  design: Pick<DesignSystem, "undo" | "redo">;
  canvasScheme: Ref<DesignScheme>;
  /** Steps back from the explorer's isolated or selected table; false when there is none. */
  stepBackDatabase: () => boolean;
  /** Closes the DB explorer, back to the canvas. */
  closeDatabase: () => void;
  /** The open page's zoom, which fit and reset act on while a page shows. */
  page: () => CanvasZoomControls;
  /** The Flows tab's camera, which fit and reset act on in that mode. */
  flows: Pick<CanvasZoom, "fitAll" | "reset">;
  /** The Design system canvas's camera, which fit and reset act on in that mode, and the Focus view's while it is open. */
  components: Pick<CanvasZoom, "fitAll" | "reset"> & {
    focusNode: Readonly<Ref<string | undefined>>;
    focusCamera: Pick<CanvasZoom, "fitAll" | "reset">;
  };
}

/** What the viewer's shortcuts and its top bar do and share. */
export interface ViewerShortcuts {
  undo: () => void;
  redo: () => void;
  /** Tries the shortcuts a key fires in the view the canvas shows, until one acts; true when one did. */
  run: (event: KeyboardEvent) => boolean;
}

function always(act: () => void): () => boolean {
  return () => {
    act();
    return true;
  };
}

/** Brings every page of the Overview back while one is isolated: true when it did. */
function showsEveryPage(overview: MockupOverview): boolean {
  if (overview.isolated.value === undefined) return false;
  overview.isolate(undefined);
  return true;
}

/** Whether a block or the page header is selected. */
function hasSelection(editing: MockupEditing): boolean {
  return editing.selection.value !== undefined || editing.pageSelected.value;
}

/** What the canvas shows, which decides the shortcuts that act. */
function viewOf(options: ViewerShortcutsOptions): MockupView {
  const mode = options.mode.value;
  if (mode !== "pages") return mode;
  if (options.isDatabase.value) return "database";
  if (options.isOverview.value) {
    return options.isReadOnly.value ? "overview_version" : "overview";
  }
  if (options.isPreviewing.value) return "preview";
  return options.isReadOnly.value ? "version" : "current";
}

/**
 * The viewer's keyboard: the shortcuts table's actions, each of the view the
 * canvas shows, fired by the window's key presses outside a field, by an
 * Escape a field of the inspector left, and by an Escape the preview frame
 * reports. In the Design system mode, undo and redo take back the design
 * system's writes, the tools and the zoom keys act on that mode's canvas, and
 * no key reaches the hidden page; the build page takes the search, the sheet
 * and the Escape that leaves it. Escape steps back from the innermost thing
 * going on: an armed block, the comment tool, a pin, a
 * selected item (its block stays selected), the selection, an isolated page
 * of the Overview, and in Preview, the comment tool or a pin before Preview
 * itself. An open floating panel closes before any of them. The actions on a
 * block, moving, duplicating, removing and stepping to a neighbour, wait while
 * one of its items is selected: what the canvas outlines is the item.
 *
 * A key pressed outside a field is read in the capture phase, before the
 * page's other listeners, and none of them sees one a shortcut acted on; a
 * field's Escape is read in the bubble phase, once the field had its turn.
 */
export function useMockupViewerShortcuts(
  options: ViewerShortcutsOptions,
): ViewerShortcuts {
  const { editor, editing, pins, panels, history, overview } = options;

  const isPages = computed(() => options.mode.value === "pages");

  function zoomed(): Pick<CanvasZoom, "fitAll" | "reset"> {
    switch (options.mode.value) {
      case "design":
        return options.components.focusNode.value === undefined
          ? options.components
          : options.components.focusCamera;
      case "flows":
        return options.flows;
      default:
        return options.isOverview.value ? overview : pageZoom();
    }
  }

  function pageZoom(): Pick<CanvasZoom, "fitAll" | "reset"> {
    const { fit, reset } = options.page();
    return { fitAll: fit, reset };
  }

  function undo(): void {
    if (!isPages.value) return void options.design.undo();
    if (!editor.canUndo.value) return;
    editor.undo();
    editing.markMoved();
  }

  function redo(): void {
    if (!isPages.value) return void options.design.redo();
    if (!editor.canRedo.value) return;
    editor.redo();
    editing.markMoved();
  }

  function stepBack(): boolean {
    if (editing.cancelPlacing() || pins.cancel()) return true;
    if (editing.itemSelection.value !== undefined) {
      editing.itemSelection.value = undefined;
      panels.reveal("right");
      return true;
    }
    const wasSelected = hasSelection(editing);
    editing.selection.value = undefined;
    return wasSelected || showsEveryPage(overview);
  }

  function onSelection(act: () => void): () => boolean {
    return () => {
      const isBlockSelected =
        editing.selection.value !== undefined &&
        editing.itemSelection.value === undefined;
      if (!isBlockSelected) return false;
      act();
      return true;
    };
  }

  const actions: Record<MockupShortcutId, () => boolean> = {
    pointer_tool: always(() => options.chooseTool("pointer")),
    hand_tool: always(() => options.chooseTool("hand")),
    left_panel: always(() => panels.toggle("left")),
    right_panel: always(() => panels.toggle("right")),
    close_panel: options.closePanel,
    shortcuts: always(() => (options.showsShortcuts.value = true)),
    search: always(options.openSearch),
    select_previous: onSelection(() => editing.selectSibling(-1)),
    select_next: onSelection(() => editing.selectSibling(1)),
    move_up: onSelection(() => editing.moveBy(-1)),
    move_down: onSelection(() => editing.moveBy(1)),
    duplicate: onSelection(() => editing.duplicate()),
    remove: onSelection(() => editing.remove()),
    insert_placed: () => editing.insertPlaced(),
    cancel: stepBack,
    comment: always(() => pins.togglePlacing()),
    undo: always(undo),
    redo: always(redo),
    back_to_current: always(history.backToCurrent),
    close_page: always(options.closePage),
    close_build: always(options.closeBuild),
    fit_all: always(() => zoomed().fitAll()),
    reset_zoom: always(() => zoomed().reset()),
    preview: always(
      () => (options.isPreviewing.value = !options.isPreviewing.value),
    ),
    close_preview: always(() => (options.isPreviewing.value = false)),
    canvas_scheme: always(
      () =>
        (options.canvasScheme.value =
          options.canvasScheme.value === "dark" ? "light" : "dark"),
    ),
    database_back: options.stepBackDatabase,
    close_database: always(options.closeDatabase),
  };

  const view = computed(() => viewOf(options));

  function run(event: KeyboardEvent): boolean {
    return matchShortcuts(event, view.value).some((id) => actions[id]());
  }

  function onKeydown(event: KeyboardEvent): void {
    if (isFieldKey(event.target) || !run(event)) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function onFieldEscape(event: KeyboardEvent): void {
    if (!isFieldKey(event.target) || !hasSelection(editing)) return;
    if (isInspectorEscape(event) && run(event)) event.preventDefault();
  }

  onMounted(() => {
    window.addEventListener("keydown", onKeydown, true);
    window.addEventListener("keydown", onFieldEscape);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("keydown", onKeydown, true);
    window.removeEventListener("keydown", onFieldEscape);
  });

  return { undo, redo, run };
}
