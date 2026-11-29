<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { mockupCaptureUrl } from "../utils/mockup";

/**
 * The first page of a mockup as its card shows it: the image the Overview
 * stored beside the spec, 240 px wide on a dotted band, its top cropped by
 * the band. It draws no page. A mockup with no stored image, or whose image
 * cannot be loaded, leaves a quiet icon on the band.
 */
const props = defineProps<{
  name: string;
  /** When the stored image was written, ISO 8601; absent when the mockup has none. */
  capturedAt?: string;
}>();

const baseURL = useDmsRuntimeConfig().public.dms?.baseURL;

const failedUrl = ref<string>();
const url = computed(() =>
  props.capturedAt
    ? mockupCaptureUrl(baseURL, props.name, props.capturedAt)
    : undefined,
);
const shown = computed(() => (url.value === failedUrl.value ? undefined : url.value));

watch(url, (next) => {
  if (next !== failedUrl.value) failedUrl.value = undefined;
});
</script>

<template>
  <div
    class="bg-elevated/40 relative flex h-[172px] justify-center overflow-hidden bg-[radial-gradient(var(--ui-border)_1px,transparent_1px)] bg-[length:14px_14px] pt-4"
    aria-hidden="true"
    data-dms-mockup-thumbnail
  >
    <div v-if="shown" class="pointer-events-none h-fit rounded-t-md shadow-sm">
      <img
        :src="shown"
        alt=""
        class="bg-default block w-60 max-w-full rounded-t-md"
        loading="lazy"
        decoding="async"
        draggable="false"
        data-dms-mockup-thumbnail-image
        @error="failedUrl = shown"
      />
    </div>
    <div v-else class="grid place-items-center self-center">
      <UIcon
        name="i-lucide-layout-template"
        class="text-dimmed size-8"
        data-dms-mockup-thumbnail-placeholder
      />
    </div>
  </div>
</template>
