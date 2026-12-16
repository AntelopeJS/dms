<script setup lang="ts">
import { computed, ref } from "vue";
import { mockupCaptureUrl } from "../utils/mockup";
import type { CardImageState } from "../utils/mockupCardImage";
import type { SketchScheme } from "../utils/sketch";

/**
 * The first page of a mockup as its card shows it: the image the Overview or
 * the list's own redraw stored beside the spec, 240 px wide on a dotted band,
 * its top cropped by the band. It draws no page. A mockup with no stored
 * image, or whose image cannot be loaded, leaves a quiet icon on the band. An
 * image that is out of date, or being redrawn, stays on the card dimmed under
 * an Updating pill, the icon with the pill when there is none; an image whose
 * redraw failed is not shown at all, so the card never shows an image that no
 * longer matches the mockup.
 */
const props = withDefaults(
  defineProps<{
    name: string;
    /** The color scheme of the image the card shows. */
    scheme: SketchScheme;
    /** When the stored image of `scheme` was written, ISO 8601; absent when the mockup has none. */
    capturedAt?: string;
    /** Where the image stands against the dashboard's scheme and locale. */
    state?: CardImageState;
  }>(),
  { capturedAt: undefined, state: "fresh" },
);

const baseURL = useDmsRuntimeConfig().public.dms?.baseURL;
const { t } = useI18n();

const failedUrl = ref<string>();
const url = computed(() =>
  props.capturedAt && props.state !== "failed"
    ? mockupCaptureUrl(baseURL, props.name, props.scheme, props.capturedAt)
    : undefined,
);
const shown = computed(() =>
  url.value === failedUrl.value ? undefined : url.value,
);
const isUpdating = computed(
  () => props.state === "stale" || props.state === "drawing",
);
</script>

<template>
  <div class="relative" data-dms-mockup-thumbnail :data-state="state">
    <div
      class="bg-elevated/40 relative flex h-43 justify-center overflow-hidden bg-[radial-gradient(var(--ui-border)_1px,transparent_1px)] bg-[length:14px_14px] pt-4"
      aria-hidden="true"
    >
      <div
        v-if="shown"
        class="pointer-events-none h-fit rounded-t-md shadow-sm"
        :class="{ 'opacity-55': isUpdating }"
      >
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
    <UBadge
      v-if="isUpdating"
      color="neutral"
      variant="subtle"
      size="sm"
      icon="i-lucide-refresh-cw"
      class="pointer-events-none absolute right-2.5 bottom-2.5 z-10"
      role="status"
      data-dms-mockup-updating
    >
      {{ t("dms.mockup.card_updating") }}
    </UBadge>
  </div>
</template>
