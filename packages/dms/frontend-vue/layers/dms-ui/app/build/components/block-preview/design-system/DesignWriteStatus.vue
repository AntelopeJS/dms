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

/** The folder of the design system `name`: `design/` for `default`. */
function systemFolder(name: string | undefined): string {
  return name === undefined || name === "default"
    ? "design/"
    : `design-systems/${name}/`;
}

/**
 * What the status says once nothing is being written: where changes go, or
 * the last change and where it went. `folder` is the design system's folder,
 * undefined while the mockup's draft stands in front of it.
 */
function settled(folder: string | undefined): string {
  const change = last.value;
  if (!change) {
    return folder === undefined
      ? t(`${K}.source_draft`)
      : t(`${K}.source`, { folder });
  }
  const what = t(`${K}.change_${change.kind}`);
  if (change.undone) return t(`${K}.undone`, { what });
  if (change.kind === "apply_draft" || change.kind === "discard_draft")
    return t(`${K}.done_${change.kind}`);
  return folder === undefined
    ? t(`${K}.written_draft`, { what })
    : t(`${K}.written`, { what, folder });
}

const text = computed(() => {
  if (status.value === "failed")
    return t(`${K}.write_failed`, { error: problem.value ?? "" });
  if (status.value === "writing") return t(`${K}.writing`);
  if (!isEditable.value)
    return t(`${K}.not_editable`, { reason: snapshot.value?.reason ?? "" });
  const draft = snapshot.value?.draft?.exists === true;
  if (draft && draftSettings.value.length > 0 && !last.value?.undone) {
    const settings = draftSettings.value.map(({ key }) => settingName(key, t));
    return t(`${K}.draft_settings`, { settings: settings.join(", ") });
  }
  return settled(
    draft ? undefined : systemFolder(snapshot.value?.system?.name),
  );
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
