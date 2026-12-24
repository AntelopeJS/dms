<script setup lang="ts">
import { computed } from "vue";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";

/**
 * What a build of the mockup is about to do, in one line, each part of which
 * leads to its entries of the list, and the button that starts it. Starting
 * it is the approval.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();

const PREFIX = "dms.mockup.build_page";

const { t } = useI18n();
const { building, title } = props.workbench;
const { list, plan, buildable, ticked, isSending, start } = building;
const { models, modules, comments } = building;

const facts = computed(() => {
  const [model] = models.value;
  const [module] = modules.value;
  const [comment] = comments.value;
  return [
    {
      name: "models",
      count: models.value.length,
      show: () => model && list.pick({ kind: "model", id: model.name }),
    },
    {
      name: "modules",
      count: modules.value.length,
      show: () => module && list.pick({ kind: "module", id: module.id }),
    },
    {
      name: "comments",
      count: comments.value.length,
      show: () => comment && list.pick({ kind: "comment", id: comment.id }),
    },
    {
      name: "to_sync",
      count: plan.value.toSync.length,
      show: () => list.filterBy("toSync"),
    },
  ].filter(({ count }) => count > 0);
});
</script>

<template>
  <header
    class="border-default bg-default border-b-thin flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
  >
    <div class="min-w-0 flex-1 basis-72">
      <h1 class="text-highlighted text-lg font-semibold break-words">
        {{ t(`${PREFIX}.title`, { title }) }}
      </h1>
      <div class="flex flex-wrap items-center gap-x-3 text-sm">
        <span
          class="text-muted"
          role="status"
          data-dms-mockup-build-summary-line
        >
          {{
            buildable.length > 0
              ? t(
                  `${PREFIX}.selected`,
                  { count: ticked.size, total: buildable.length },
                  ticked.size,
                )
              : t(`${PREFIX}.nothing`)
          }}
        </span>
        <UButton
          v-for="{ name, count, show } in facts"
          :key="name"
          size="sm"
          color="neutral"
          variant="link"
          class="px-0 font-normal underline decoration-dotted underline-offset-4"
          :data-dms-mockup-build-fact="name"
          @click="show"
        >
          {{ t(`${PREFIX}.fact_${name}`, { count }, count) }}
        </UButton>
      </div>
      <p class="text-muted text-xs">{{ t(`${PREFIX}.approval`) }}</p>
    </div>
    <UButton
      icon="i-ph-hammer"
      :loading="isSending"
      :disabled="ticked.size === 0"
      data-dms-mockup-build-start
      @click="start"
    >
      {{ t(`${PREFIX}.start`) }}
    </UButton>
  </header>
</template>
