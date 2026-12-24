<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { useBuildPreviews } from "../../../composables/block-preview/useBuildPreviews";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import { showsBuiltPage } from "../../../utils/mockupBuildList";
import MockupBuildCaptures from "./MockupBuildCaptures.vue";
import MockupBuildDetail from "./MockupBuildDetail.vue";
import MockupBuildList from "./MockupBuildList.vue";
import MockupBuildPlanBar from "./MockupBuildPlanBar.vue";
import MockupBuildRunBar from "./MockupBuildRunBar.vue";

/**
 * The build page: what a build of the mockup does before it starts, then the
 * build as the agent reports it. Both show the list of the pages, each with
 * its image, beside the entry picked in it: a page as the build leaves it,
 * next to the app's page today when it updates one. Where both do not fit,
 * the entry picked covers the list until the user goes back to it.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();

const { state, building, mode } = props.workbench;
const { run, list } = building;

const pages = computed(() =>
  list.everyGroup.value.flatMap((group) => group.pages),
);
const pickedPage = computed(() => {
  const entry = list.picked.value;
  if (entry?.kind === "page") return entry.id;
  return entry?.kind === "comment" ? entry.comment.page?.id : undefined;
});
const previews = useBuildPreviews(props.workbench, {
  isShown: computed(() => mode.value === "build"),
  wanted: computed(() => {
    const picked = pickedPage.value;
    const ids = pages.value.map(({ id }) => id);
    return picked === undefined
      ? ids
      : [picked, ...ids.filter((id) => id !== picked)];
  }),
  compared: computed(
    () => new Set(pages.value.filter(showsBuiltPage).map(({ id }) => id)),
  ),
});

const views = useTemplateRef("views");
/** Where the list and the entry picked cover each other, moves the focus to the one that shows. */
async function moveFocus(isPickOpen: boolean): Promise<void> {
  await nextTick();
  const [left, target] = isPickOpen
    ? ["[data-dms-mockup-build-list]", "[data-dms-mockup-build-list-back]"]
    : [
        "[data-dms-mockup-build-detail]",
        "[data-dms-mockup-build-pick][aria-current]",
      ];
  const isCovered =
    views.value?.querySelector(left)?.getClientRects().length === 0;
  if (isCovered) views.value?.querySelector<HTMLElement>(target)?.focus();
}
watch(list.isPickOpen, moveFocus);
</script>

<template>
  <div
    class="bg-muted @container/build flex min-h-0 flex-1 flex-col"
    data-dms-mockup-build-page
  >
    <div v-if="!state || run === undefined" class="space-y-4 p-4">
      <USkeleton class="h-7 w-64" />
      <USkeleton class="h-40 w-full" />
    </div>
    <template v-else>
      <MockupBuildRunBar v-if="run" :workbench="workbench" :run="run" />
      <MockupBuildPlanBar v-else :workbench="workbench" />
      <div ref="views" class="flex min-h-0 flex-1">
        <MockupBuildList
          :workbench="workbench"
          :previews="previews"
          :class="{ '@max-3xl/build:hidden': list.isPickOpen.value }"
        />
        <MockupBuildDetail
          :workbench="workbench"
          :previews="previews"
          :class="{ '@max-3xl/build:hidden': !list.isPickOpen.value }"
        />
      </div>
      <MockupBuildCaptures :workbench="workbench" :previews="previews" />
    </template>
  </div>
</template>
