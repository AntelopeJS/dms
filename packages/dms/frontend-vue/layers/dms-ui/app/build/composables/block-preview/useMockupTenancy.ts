import { computed, ref, type Ref, watch } from "vue";
import type { MockupModule } from "../../utils/mockup";
import { providesTenancy } from "../../utils/mockupModules";
import { activeTenantId } from "../../utils/mockupTenancy";
import type { MockupTenant } from "../../utils/mockupTenants";

/**
 * How the viewer shows the mockup: as written, or in SaaS mode, as one
 * workspace of the app sees it. SaaS mode is there while some installed
 * module owns a tenant access gate, whatever page is open. The tenant is the one
 * picked, else the first of the spec's tenants, and the first again once the
 * one picked leaves them. The pick is kept in memory, as the Real data one
 * is; `initial` is the tenant the page's query starts on.
 */
export function useMockupTenancy(
  modules: Readonly<Ref<readonly MockupModule[]>>,
  tenants: Readonly<Ref<readonly MockupTenant[] | undefined>>,
  initial?: string,
) {
  const picked = ref(initial);
  const isSaas = computed(() => modules.value.some(providesTenancy));
  const active = computed(() =>
    activeTenantId(tenants.value ?? [], picked.value),
  );
  watch(active, (id) => {
    picked.value = id;
  });
  return {
    isSaas,
    /** The tenant the page is drawn as; none in single-tenant mode, and for a spec that lists no tenant. */
    tenant: computed(() => (isSaas.value ? active.value : undefined)),
    pickTenant: (id: string) => {
      picked.value = id;
    },
  };
}
