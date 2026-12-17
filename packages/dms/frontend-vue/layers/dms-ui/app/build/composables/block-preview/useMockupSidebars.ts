import { computed, type Ref } from "vue";
import type { MockupPageState, MockupState } from "../../utils/mockup";
import type { MockupSidebarExtras } from "../../utils/mockupFrame";
import { mockupSidebarWorkspace } from "../../utils/mockupTenancy";

/**
 * What the frame draws besides the sidebar's menu, as the page view and every
 * frame of the Overview draw it: the spec's sketches and, in SaaS mode, the
 * workspace switcher on the active tenant, with only that tenant's rows hidden
 * (or the workspace the spec names, fixed, when SaaS mode gives none),
 * and the top bar's actions and the dock's chips the spec adds.
 * `sidebars` holds each page's, built once and rebuilt when the spec, the
 * tenant or the pages change; `sidebarOf` builds the one of `id`, which is
 * none while no page is viewed.
 */
export function useMockupSidebars(
  spec: Readonly<Ref<MockupState | undefined>>,
  tenant: Readonly<Ref<string | undefined>>,
  pages: Readonly<Ref<readonly MockupPageState[]>>,
) {
  function sidebarOf(id: string | undefined): MockupSidebarExtras {
    return {
      widgets: spec.value?.sidebar?.widgets,
      topBarActions: spec.value?.topBar?.actions,
      dockWidgets: spec.value?.dock?.widgets,
      workspace: mockupSidebarWorkspace(spec.value, tenant.value, id),
    };
  }
  const sidebars = computed(
    () => new Map(pages.value.map((page) => [page.id, sidebarOf(page.id)])),
  );
  return { sidebars, sidebarOf };
}
