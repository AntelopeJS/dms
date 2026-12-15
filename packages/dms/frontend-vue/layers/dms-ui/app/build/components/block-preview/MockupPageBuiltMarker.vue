<script setup lang="ts">
import { computed } from "vue";
import {
  BUILT_STATUS_TONE,
  builtStatus,
  type MockupBuiltRelation,
} from "../../utils/mockupBuilt";

/**
 * Where a page of the Pages tab stands against its built page: the status
 * dot, named by its label, or "new" for a page no built page stands behind.
 */
const props = defineProps<{ relation?: MockupBuiltRelation }>();

const { t } = useI18n();

const status = computed(() =>
  props.relation ? builtStatus(props.relation) : undefined,
);
const label = computed(() =>
  status.value === undefined
    ? t("dms.mockup.page_new")
    : t(`dms.mockup.built_status_${status.value}`),
);
</script>

<template>
  <span
    v-if="status === undefined"
    class="text-dimmed ms-1 text-xs"
    data-dms-mockup-page-built="new"
  >
    {{ label }}
  </span>
  <span
    v-else
    role="img"
    class="ms-1.5 inline-block size-2 rounded-full align-middle"
    :class="BUILT_STATUS_TONE[status].dot"
    :aria-label="label"
    :title="label"
    :data-dms-mockup-page-built="status"
  />
</template>
