<script setup lang="ts">
import { computed } from "vue";
import type {
  AtomUsage,
  CodeAtomUsage,
  MockupAtomUsage,
} from "../../../../utils/mockupAtomUsage";

/**
 * Where a card is used, behind a disclosure: "Used in 3 pages · 2 lines of
 * code". Each place of the mockup is a row, its page then its block, that
 * goes there; each line of the project's code names its file and line.
 */
const props = defineProps<{ usages: readonly AtomUsage[] }>();
const emit = defineEmits<{ goTo: [place: MockupAtomUsage] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const places = computed(() =>
  props.usages.filter(
    (usage): usage is MockupAtomUsage => usage.kind === "mockup",
  ),
);
const lineKey = (usage: CodeAtomUsage) => `${usage.file}:${usage.line}`;
/** The lines of code, each once: a line that draws two atoms has two usages. */
const lines = computed(() => [
  ...new Map(
    props.usages
      .filter((usage): usage is CodeAtomUsage => usage.kind === "code")
      .map((usage) => [lineKey(usage), usage]),
  ).values(),
]);
const pages = computed(
  () => new Set(places.value.map((usage) => usage.page)).size,
);
</script>

<template>
  <UCollapsible class="group/places" data-dms-component-places>
    <UButton
      color="neutral"
      variant="ghost"
      class="text-toned hover:text-highlighted gap-1.5 p-0 text-xs font-medium hover:bg-transparent"
      data-dms-component-places-summary
    >
      <UIcon
        name="i-ph-caret-right"
        class="size-3.5 transition-transform group-data-[state=open]/places:rotate-90"
      />
      {{ t(`${K}.tuner.used_in`) }}
      <span class="text-muted font-normal">
        {{ t(`${K}.tuner.used_pages`, { count: pages }, pages) }}
        <template v-if="lines.length">
          · {{ t(`${K}.in_code`, { count: lines.length }, lines.length) }}
        </template>
      </span>
    </UButton>
    <template #content>
      <div class="-mx-2 flex flex-col pt-1.5">
        <DmsRowButton
          v-for="(usage, index) in places"
          :key="`${usage.page}${usage.pointer ?? ''}${index}`"
          class="focus-visible:bg-elevated group/usage rounded-lg px-2 py-1.5"
          data-dms-component-go-to
          @click="emit('goTo', usage)"
        >
          <UIcon name="i-ph-browser" class="text-muted size-4 shrink-0" />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="text-highlighted truncate text-xs">
              {{ usage.pageTitle }}
            </span>
            <span class="text-muted text-2xs font-label truncate">
              {{ usage.blockType ?? t(`${K}.page_header`) }}
            </span>
          </span>
          <span
            class="text-muted group-hover/usage:text-highlighted flex shrink-0 items-center gap-1 text-xs"
          >
            {{ t(`${K}.go_to`) }}
            <UIcon name="i-ph-arrow-right" class="size-3.5" />
          </span>
        </DmsRowButton>
        <div
          v-for="usage in lines"
          :key="lineKey(usage)"
          class="flex items-center gap-3 px-2 py-1.5"
          data-dms-component-code-line
        >
          <UIcon name="i-ph-file-code" class="text-muted size-4 shrink-0" />
          <span
            class="text-toned text-2xs font-label min-w-0 flex-1 truncate"
            :title="lineKey(usage)"
          >
            {{ lineKey(usage) }}
          </span>
        </div>
      </div>
    </template>
  </UCollapsible>
</template>
