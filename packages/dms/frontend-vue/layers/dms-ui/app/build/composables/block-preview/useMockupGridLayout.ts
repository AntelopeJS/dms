import { computed, type Ref } from "vue";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import type { MockupPanels, MockupPanelSide } from "./useMockupPanels";

const GRID_COLUMNS = {
  both: "grid-cols-[16rem_minmax(0,1fr)_20rem]",
  left: "grid-cols-[16rem_minmax(0,1fr)]",
  right: "grid-cols-[minmax(0,1fr)_20rem]",
  none: "grid-cols-[minmax(0,1fr)]",
};

interface GridLayoutOptions {
  panels: MockupPanels;
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  isReadOnly: Readonly<Ref<boolean>>;
  isOverview: Readonly<Ref<boolean>>;
  isDatabase: Readonly<Ref<boolean>>;
  isPreviewing: Readonly<Ref<boolean>>;
  isVirtual: Readonly<Ref<boolean>>;
  isHistoryOpen: Readonly<Ref<boolean>>;
  focusCanvas: () => void;
}

/**
 * Whether the spec can be edited, which side panels the viewer shows, and the
 * grid columns they leave the canvas. `canEdit` holds on the spec's page view
 * alone: the Overview, the DB explorer, Preview, a past version and a
 * generated form page edit nothing. The block panels show on the left and the
 * inspector on the right when they are open and the spec can be edited, the
 * history in place of the inspector while it is open. `handles` says which
 * canvas-edge handles show: one per closed panel the spec can edit, none for
 * the inspector while the history holds its place. `setPanel` opens or closes
 * a panel from its handle or its ✕, then focuses the canvas, since the button
 * it came from unmounts.
 */
export function useMockupGridLayout(options: GridLayoutOptions) {
  const canEdit = computed(
    () =>
      !!options.spec.value &&
      !options.isReadOnly.value &&
      !options.isOverview.value &&
      !options.isDatabase.value &&
      !options.isPreviewing.value &&
      !options.isVirtual.value,
  );
  const showsLeft = computed(
    () => options.panels.open.value.left && canEdit.value,
  );
  const showsInspector = computed(
    () =>
      options.panels.open.value.right &&
      canEdit.value &&
      !options.isHistoryOpen.value,
  );
  const showsRight = computed(
    () => showsInspector.value || options.isHistoryOpen.value,
  );
  const gridClass = computed(() => {
    if (showsLeft.value && showsRight.value) return GRID_COLUMNS.both;
    if (showsLeft.value) return GRID_COLUMNS.left;
    return showsRight.value ? GRID_COLUMNS.right : GRID_COLUMNS.none;
  });
  const handles = computed<Record<MockupPanelSide, boolean>>(() => ({
    left: canEdit.value && !options.panels.open.value.left,
    right:
      canEdit.value &&
      !options.panels.open.value.right &&
      !options.isHistoryOpen.value,
  }));
  function setPanel(side: MockupPanelSide, isOpen: boolean): void {
    if (isOpen) options.panels.reveal(side);
    else options.panels.close(side);
    options.focusCanvas();
  }
  return { canEdit, showsLeft, showsInspector, gridClass, handles, setPanel };
}
