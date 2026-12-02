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
const lines = computed(() =>
  props.usages.filter((usage): usage is CodeAtomUsage => usage.kind === "code"),
);
const pages = computed(
  () => new Set(places.value.map((usage) => usage.page)).size,
);
</script>

<template>
  <details class="group/places" data-dms-component-places>
    <summary
      class="text-toned hover:text-highlighted flex cursor-pointer list-none items-center gap-1.5 text-xs font-medium [&::-webkit-details-marker]:hidden"
      data-dms-component-places-summary
    >
      <UIcon
        name="i-ph-caret-right"
        class="size-3.5 transition-transform group-open/places:rotate-90"
      />
      {{ t(`${K}.tuner.used_in`) }}
      <span class="text-muted font-normal">
        {{ t(`${K}.tuner.used_pages`, { count: pages }, pages) }}
        <template v-if="lines.length">
          · {{ t(`${K}.in_code`, { count: lines.length }, lines.length) }}
        </template>
      </span>
    </summary>
    <div class="-mx-2 flex flex-col pt-1.5">
      <button
        v-for="(usage, index) in places"
        :key="`${usage.page}${usage.pointer ?? ''}${index}`"
        type="button"
        class="hover:bg-elevated focus-visible:bg-elevated group/usage flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-start outline-none"
        data-dms-component-go-to
        @click="emit('goTo', usage)"
      >
        <UIcon name="i-ph-browser" class="text-muted size-4 shrink-0" />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-highlighted truncate text-xs">
            {{ usage.pageTitle }}
          </span>
          <span class="text-muted truncate font-mono text-[11px]">
            {{ usage.blockType ?? t(`${K}.page_header`) }}
          </span>
        </span>
        <span
          class="text-muted group-hover/usage:text-highlighted flex shrink-0 items-center gap-1 text-xs"
        >
          {{ t(`${K}.go_to`) }}
          <UIcon name="i-ph-arrow-right" class="size-3.5" />
        </span>
      </button>
      <div
        v-for="usage in lines"
        :key="`${usage.file}:${usage.line}`"
        class="flex items-center gap-3 px-2 py-1.5"
        data-dms-component-code-line
      >
        <UIcon name="i-ph-file-code" class="text-muted size-4 shrink-0" />
        <span
          class="text-toned min-w-0 flex-1 truncate font-mono text-[11px]"
          :title="`${usage.file}:${usage.line}`"
        >
          {{ usage.file }}:{{ usage.line }}
        </span>
      </div>
    </div>
  </details>
</template>
