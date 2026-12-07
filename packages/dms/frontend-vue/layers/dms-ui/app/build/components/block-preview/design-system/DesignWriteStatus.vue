<script setup lang="ts">
import { computed } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import { settingName } from "../../../utils/designDraftSettingText";

/**
 * Where the project's design system stands, under the inspector of the
 * Design system and the Components modes alike: writing, written or undone
 * and what, the draft applied or discarded, or not written and why, a stale
 * tab's refusal included.
 */
const props = defineProps<{
  design: Pick<
    DesignSystem,
    "status" | "problem" | "last" | "isEditable" | "snapshot" | "draftSettings"
  >;
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const { status, problem, last, isEditable, snapshot, draftSettings } =
  props.design;

const text = computed(() => {
  if (status.value === "failed")
    return t(`${K}.write_failed`, { error: problem.value ?? "" });
  if (status.value === "writing") return t(`${K}.writing`);
  if (!isEditable.value)
    return t(`${K}.not_editable`, { reason: snapshot.value?.reason ?? "" });
  const draft = snapshot.value?.edits === "draft";
  if (draft && draftSettings.value.length > 0 && !last.value?.undone) {
    const settings = draftSettings.value.map(({ key }) => settingName(key, t));
    return t(`${K}.draft_settings`, { settings: settings.join(", ") });
  }
  if (!last.value) return t(draft ? `${K}.source_draft` : `${K}.source`);
  const what = t(`${K}.change_${last.value.kind}`);
  if (last.value.undone) return t(`${K}.undone`, { what });
  if (last.value.kind === "apply_draft" || last.value.kind === "discard_draft")
    return t(`${K}.done_${last.value.kind}`);
  return t(draft ? `${K}.written_draft` : `${K}.written`, { what });
});
</script>

<template>
  <p
    class="min-w-0 flex-1 text-xs text-pretty break-words"
    :class="status === 'failed' ? 'text-error' : 'text-muted'"
    role="status"
    data-dms-design-status
  >
    {{ text }}
  </p>
</template>
