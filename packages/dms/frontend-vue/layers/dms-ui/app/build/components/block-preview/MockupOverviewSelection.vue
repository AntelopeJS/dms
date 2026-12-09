<script setup lang="ts">
import { CANVAS_COVER_ATTRIBUTE } from "../../composables/block-preview/useCanvasCamera";

/**
 * The pill at the top of the Overview while a page is picked or isolated: the
 * page's icon and title, Open in builder, and Focus, which isolates the page
 * with the pages its arrows reach and, once it has, reads Show all pages.
 * A fit keeps the frames clear of it.
 */
const props = defineProps<{
  title: string;
  icon?: string;
  isIsolated: boolean;
}>();

const emit = defineEmits<{ open: []; isolate: [] }>();

const { t } = useI18n();
</script>

<template>
  <div
    role="toolbar"
    class="bg-default ring-default text-highlighted pointer-events-auto flex items-center gap-1 rounded-full p-1 ps-3 text-sm shadow-md ring-1"
    data-dms-mockup-overview-selection
    v-bind="{ [CANVAS_COVER_ATTRIBUTE]: '' }"
  >
    <UIcon
      v-if="props.icon"
      :name="props.icon"
      class="text-primary size-4 shrink-0"
    />
    <span class="max-w-64 truncate font-medium">{{ props.title }}</span>
    <span class="bg-accented mx-1 h-5 w-px shrink-0" />
    <UButton
      size="xs"
      color="neutral"
      variant="ghost"
      icon="i-ph-arrow-square-out"
      class="rounded-full"
      data-dms-mockup-overview-selection-open
      @click="emit('open')"
    >
      {{ t("dms.mockup.overview_open_button") }}
    </UButton>
    <UButton
      size="xs"
      color="neutral"
      :variant="props.isIsolated ? 'soft' : 'ghost'"
      icon="i-ph-crosshair"
      class="rounded-full"
      :aria-pressed="props.isIsolated"
      data-dms-mockup-overview-isolate
      @click="emit('isolate')"
    >
      {{
        props.isIsolated
          ? t("dms.mockup.overview_show_all")
          : t("dms.mockup.overview_isolate")
      }}
    </UButton>
  </div>
</template>
