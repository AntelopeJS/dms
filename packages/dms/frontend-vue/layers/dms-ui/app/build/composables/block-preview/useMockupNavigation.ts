import { computed, type Ref } from "vue";
import type {
  MockupCategory,
  MockupModule,
  MockupPageState,
  MockupSettings,
} from "../../utils/mockup";
import {
  mockupNavigation,
  type MockupSidebarExtras,
} from "../../utils/mockupFrame";

/** What the sidebar of the page view lists and draws. */
interface NavigationOptions {
  title: Readonly<Ref<string>>;
  categories: Readonly<Ref<readonly MockupCategory[]>>;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  /** The page drawn as the current one. */
  currentPage: Readonly<Ref<MockupPageState | undefined>>;
  /** The page the viewer works on, none while the module store is open. */
  viewedPage: Readonly<Ref<MockupPageState | undefined>>;
  modules: Readonly<Ref<readonly MockupModule[]>>;
  settings: Readonly<Ref<MockupSettings | undefined>>;
  /** The catalog modules the mockup lacks, whose sidebar widgets are not drawn. */
  absentModules: Readonly<Ref<readonly string[] | undefined>>;
  isStoreOpen: Readonly<Ref<boolean>>;
  /** Whether the sidebar edits its sections. */
  canEdit: Readonly<Ref<boolean>>;
  /** What the sidebar of the viewed page draws besides its menu. */
  sidebarOf: (id: string | undefined) => MockupSidebarExtras;
}

/** The sidebar the page view draws, for the page it shows. */
export function useMockupNavigation(options: NavigationOptions) {
  return computed(() =>
    mockupNavigation({
      title: options.title.value,
      categories: options.categories.value,
      pages: options.pages.value,
      active: options.currentPage.value?.id,
      editable: options.canEdit.value,
      modules: options.modules.value,
      settings: options.settings.value,
      absentModules: options.absentModules.value,
      isStoreOpen: options.isStoreOpen.value,
      ...options.sidebarOf(options.viewedPage.value?.id),
    }),
  );
}
