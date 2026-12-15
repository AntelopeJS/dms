import { computed, type Ref } from "vue";
import type { MockupSpecDocument } from "../../utils/mockupSpec";

interface GridLayoutOptions {
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  isReadOnly: Readonly<Ref<boolean>>;
  isOverview: Readonly<Ref<boolean>>;
  isDatabase: Readonly<Ref<boolean>>;
  isPreviewing: Readonly<Ref<boolean>>;
  isVirtual: Readonly<Ref<boolean>>;
}

/**
 * Whether the spec can be edited, which is whether the side drawers show, open
 * or folded to their rails. `canEdit` holds on the spec's page view alone: the
 * Overview, the DB explorer, Preview, a past version and a generated form page
 * edit nothing.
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
  return { canEdit };
}
