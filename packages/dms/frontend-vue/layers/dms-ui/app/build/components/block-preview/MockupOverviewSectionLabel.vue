<script setup lang="ts">
import { computed } from "vue";
import type { OverviewSectionTitle } from "../../utils/mockupOverviewSections";

/**
 * The header over a row of the Overview: the category, module or Settings it
 * holds, with its icon, and for a module its `/modules/<id>` root, owner only.
 */
const props = defineProps<{ label: OverviewSectionTitle }>();

const { t } = useI18n();
const { processI18n } = useTranslation();

const title = computed(() => {
  if (props.label.module) return processI18n(props.label.module.title);
  if (props.label.isSettings) return t("dms.mockup.overview_settings");
  return props.label.category?.title ?? t("dms.mockup.section_default");
});
const icon = computed(() => {
  if (props.label.module) return props.label.module.icon;
  return props.label.isSettings
    ? "i-ph-gear-light"
    : props.label.category?.icon;
});
</script>

<template>
  <div
    class="text-highlighted mb-10 flex w-fit max-w-full items-center gap-2 text-base font-semibold"
  >
    <UIcon v-if="icon" :name="icon" class="text-muted size-4 shrink-0" />
    <span
      class="max-w-full shrink-0 truncate"
      data-dms-mockup-overview-section-title
    >
      {{ title }}
    </span>
    <span
      v-if="label.module"
      class="text-muted inline-flex min-w-0 items-center gap-1.5 text-xs font-normal"
      data-dms-mockup-overview-module-root
    >
      <code class="min-w-0 truncate">
        {{ `/modules/${label.module.id}` }}
      </code>
      <UIcon name="i-ph-lock-simple" class="size-3.5 shrink-0" />
      <span class="shrink-0">
        {{ t("dms.mockup.store_owner_only") }}
      </span>
    </span>
  </div>
</template>
