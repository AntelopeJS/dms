import { computed, type Ref, watch } from "vue";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import type { MockupPanels } from "./useMockupPanels";

interface GridLayoutOptions {
  panels: MockupPanels;
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  isReadOnly: Readonly<Ref<boolean>>;
  isOverview: Readonly<Ref<boolean>>;
  isDatabase: Readonly<Ref<boolean>>;
  isPreviewing: Readonly<Ref<boolean>>;
  isVirtual: Readonly<Ref<boolean>>;
  isHistoryOpen: Readonly<Ref<boolean>>;
}

/**
 * Whether the spec can be edited, and whether the right drawer shows, open or
 * folded to its rail. `canEdit` holds on the spec's page view alone: the
 * Overview, the DB explorer, Preview, a past version and a generated form page
 * edit nothing. The left drawer shows while the spec can be edited, the right
 * one too, or while the history is open, which then takes the inspector's
 * place in it and opens it.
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
  const showsRight = computed(
    () => canEdit.value || options.isHistoryOpen.value,
  );
  watch(options.isHistoryOpen, (isOpen) => {
    if (isOpen) options.panels.reveal("right");
  });
  return { canEdit, showsRight };
}
