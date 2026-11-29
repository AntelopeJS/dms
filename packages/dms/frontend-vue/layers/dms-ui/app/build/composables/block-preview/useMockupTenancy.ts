import { computed, ref, type Ref, watch } from "vue";
import type { MockupModule } from "../../utils/mockup";
import {
  activeTenantId,
  type MockupTenancy,
  SAAS_MODULE_ID,
  SINGLE_TENANCY,
} from "../../utils/mockupTenancy";
import type { MockupTenant } from "../../utils/mockupTenants";

/** What the viewer opens in: SaaS mode, and the tenant it starts on. */
export interface InitialTenancy {
  saas?: boolean;
  tenant?: string;
}

/**
 * How the viewer shows the mockup: as written, or in SaaS mode, as one
 * workspace of the app sees it. SaaS mode is there while the spec lists the
 * `saas` module, and the tenant is the one picked, the first of the spec's
 * tenants until another is, and the first again once the one picked leaves
 * them. The choice is kept in memory, as the Real data one is; the page's
 * query gives what it starts as.
 */
export function useMockupTenancy(
  modules: Readonly<Ref<readonly MockupModule[]>>,
  tenants: Readonly<Ref<readonly MockupTenant[] | undefined>>,
  initial: InitialTenancy = {},
) {
  const isSaasChosen = ref(initial.saas === true);
  const picked = ref(initial.tenant);
  const hasSaas = computed(() =>
    modules.value.some((module) => module.id === SAAS_MODULE_ID),
  );
  const active = computed(() =>
    activeTenantId(tenants.value ?? [], picked.value),
  );
  watch(active, (id) => {
    picked.value = id;
  });
  const tenancy = computed<MockupTenancy>(() =>
    hasSaas.value && isSaasChosen.value
      ? {
          mode: "saas",
          ...(active.value !== undefined && { tenant: active.value }),
        }
      : SINGLE_TENANCY,
  );
  const isSaas = computed({
    get: () => tenancy.value.mode === "saas",
    set: (isOn: boolean) => {
      isSaasChosen.value = isOn;
    },
  });
  return {
    hasSaas,
    isSaas,
    tenancy,
    pickTenant: (id: string) => {
      picked.value = id;
    },
  };
}
