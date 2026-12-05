<script setup lang="ts">
import { computed } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";

/**
 * Where the project's design system stands, under the inspector of the
 * Design system and the Components modes alike: writing, written or undone
 * and what, or not written and why, a stale tab's refusal included.
 */
const props = defineProps<{
  design: Pick<
    DesignSystem,
    "status" | "problem" | "last" | "isEditable" | "snapshot"
  >;
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const { status, problem, last, isEditable, snapshot } = props.design;

const text = computed(() => {
  if (status.value === "failed")
    return t(`${K}.write_failed`, { error: problem.value ?? "" });
  if (status.value === "writing") return t(`${K}.writing`);
  if (!isEditable.value)
    return t(`${K}.not_editable`, { reason: snapshot.value?.reason ?? "" });
  if (!last.value) return t(`${K}.source`);
  const what = t(`${K}.change_${last.value.change.kind}`);
  return t(last.value.undone ? `${K}.undone` : `${K}.written`, { what });
});
</script>

<template>
  <p
    class="min-w-0 flex-1 truncate text-xs"
    :class="status === 'failed' ? 'text-error' : 'text-muted'"
    role="status"
    :title="text"
    data-dms-design-status
  >
    {{ text }}
  </p>
</template>
