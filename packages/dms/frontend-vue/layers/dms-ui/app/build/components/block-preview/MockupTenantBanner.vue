<script setup lang="ts">
import { computed } from "vue";
import type { PreviewWorkspace } from "../../utils/blockPreviewMessages";

/**
 * The strip a mockup in SaaS mode draws above its page: which tenant is
 * active, and, for each tenant-scoped entity the page holds, how many of its
 * rows that tenant sees out of all of them.
 */
const props = defineProps<{ workspace: PreviewWorkspace }>();

const { t } = useI18n();

const tenantName = computed(
  () =>
    props.workspace.tenants.find(
      (tenant) => tenant.id === props.workspace.active,
    )?.name ?? props.workspace.active,
);
const counts = computed(() =>
  props.workspace.hidden
    .map((rows) =>
      t("dms.mockup.tenant_banner_count", {
        shown: rows.shown,
        total: rows.total,
        entity: rows.entity,
      }),
    )
    .join(", "),
);
</script>

<template>
  <p
    class="bg-warning/10 text-default mx-4 mt-3 rounded-md px-2.5 py-1.5 text-[11.5px]"
    role="status"
    data-dms-mockup-tenant-banner
  >
    <i18n-t keypath="dms.mockup.tenant_banner" scope="global" tag="span">
      <template #name>
        <b>{{ tenantName }}</b>
      </template>
    </i18n-t>
    <template v-if="workspace.hidden.length > 0">
      {{ " " }}{{ t("dms.mockup.tenant_banner_hidden", { counts }) }}
    </template>
  </p>
</template>
