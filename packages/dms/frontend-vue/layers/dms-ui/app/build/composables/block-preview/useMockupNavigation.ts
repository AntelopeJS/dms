import { computed, type ComputedRef, type Ref } from "vue";
import type { PreviewNavigation } from "../../utils/blockPreviewMessages";
import { mockupNavigation } from "../../utils/mockupFrame";
import { mockupWorkspace } from "../../utils/mockupTenancy";
import type { useMockupViewerPages } from "./useMockupViewerPages";

type ViewedMockup = Pick<
  ReturnType<typeof useMockupViewerPages>,
  | "shown"
  | "title"
  | "categories"
  | "pages"
  | "modules"
  | "settings"
  | "isStoreOpen"
  | "currentPage"
  | "viewedPage"
>;

interface NavigationOptions extends ViewedMockup {
  /** Whether the sidebar edits its sections. */
  canEdit: Readonly<Ref<boolean>>;
  /** The tenant the page is drawn as in SaaS mode; none in single-tenant mode. */
  tenant: Readonly<Ref<string | undefined>>;
}

/** What the page view's sidebar lists of the mockup: its menu, the spec's sketches and, in SaaS mode, the workspace switcher. */
export function useMockupNavigation(
  options: NavigationOptions,
): ComputedRef<PreviewNavigation> {
  return computed(() =>
    mockupNavigation({
      title: options.title.value,
      categories: options.categories.value,
      pages: options.pages.value,
      active: options.currentPage.value?.id,
      editable: options.canEdit.value,
      widgets: options.shown.value?.sidebar?.widgets,
      modules: options.modules.value,
      settings: options.settings.value,
      isStoreOpen: options.isStoreOpen.value,
      workspace: mockupWorkspace(
        options.shown.value,
        options.tenant.value,
        options.viewedPage.value?.id,
      ),
    }),
  );
}
