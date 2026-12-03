import { computed, type Ref } from "vue";
import type { MockupPageState, MockupState } from "../../utils/mockup";
import type { MockupSidebarExtras } from "../../utils/mockupFrame";
import { mockupWorkspace } from "../../utils/mockupTenancy";

/**
 * What the sidebar draws besides its menu, as the page view and every frame of
 * the Overview draw it: the spec's sketches and, in SaaS mode, the workspace
 * switcher on the active tenant, with only that tenant's rows hidden.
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
      workspace: mockupWorkspace(spec.value, tenant.value, id),
    };
  }
  const sidebars = computed(
    () => new Map(pages.value.map((page) => [page.id, sidebarOf(page.id)])),
  );
  return { sidebars, sidebarOf };
}
