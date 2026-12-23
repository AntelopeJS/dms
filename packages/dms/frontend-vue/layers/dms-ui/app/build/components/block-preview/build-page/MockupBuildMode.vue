<script setup lang="ts">
import { useTemplateRef, watch } from "vue";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import MockupBuildPlan from "./MockupBuildPlan.vue";
import MockupBuildProgress from "./MockupBuildProgress.vue";

/** The build page: what a build of the mockup does before it starts, then the build as the agent reports it. */
const props = defineProps<{ workbench: MockupWorkbench }>();

const { state, building } = props.workbench;
const { run } = building;
const scroller = useTemplateRef("scroller");

watch(
  () => !!run.value,
  () => {
    if (scroller.value) scroller.value.scrollTop = 0;
  },
  { flush: "post" },
);
</script>

<template>
  <div
    ref="scroller"
    class="bg-muted min-h-0 flex-1 overflow-y-auto"
    data-dms-mockup-build-page
  >
    <div class="mx-auto flex max-w-4xl flex-col gap-6 px-6 py-8">
      <template v-if="!state || run === undefined">
        <USkeleton class="h-7 w-64" />
        <USkeleton class="h-40 w-full" />
      </template>
      <MockupBuildProgress v-else-if="run" :workbench="workbench" :run="run" />
      <MockupBuildPlan v-else :workbench="workbench" />
    </div>
  </div>
</template>
