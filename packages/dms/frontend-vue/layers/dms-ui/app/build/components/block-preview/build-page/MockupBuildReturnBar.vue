<script setup lang="ts">
import { computed } from "vue";
import { useMockupBuildText } from "../../../composables/block-preview/useMockupBuildText";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import { BUILD_CHANGE_LOOK } from "../../../utils/mockupBuildPlan";

/** Over the place the build page led to: the way back to it, and the change the user came to see. */
const props = defineProps<{ workbench: MockupWorkbench }>();

const PREFIX = "dms.mockup.build_page";

const { t } = useI18n();
const { nameOf } = useMockupBuildText();
const { open, visits } = props.workbench.building;
const change = computed(() => visits.visit.value?.change);
</script>

<template>
  <div
    v-if="visits.visit.value"
    class="border-default bg-elevated border-b-thin flex items-center gap-3 px-3 py-2 text-sm"
    data-dms-mockup-build-return
  >
    <UButton
      size="sm"
      color="neutral"
      variant="outline"
      icon="i-ph-arrow-left"
      class="shrink-0"
      data-dms-mockup-build-back
      @click="open"
    >
      {{ t(`${PREFIX}.back`) }}
    </UButton>
    <p v-if="change" class="flex min-w-0 items-center gap-1.5">
      <UIcon
        :name="BUILD_CHANGE_LOOK[change.kind].icon"
        class="size-3.5 shrink-0"
        :class="BUILD_CHANGE_LOOK[change.kind].text"
      />
      <span class="shrink-0" :class="BUILD_CHANGE_LOOK[change.kind].text">
        {{ t(`${PREFIX}.${change.kind}`) }}
      </span>
      <span class="text-highlighted truncate font-medium">
        {{ nameOf(change) }}
      </span>
    </p>
  </div>
</template>
