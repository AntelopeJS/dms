<script setup lang="ts">
import { computed } from "vue";
import type { BuildPreview } from "../../../composables/block-preview/useBuildPreviews";
import type { BuildPlanChange } from "../../../utils/mockupBuildPlan";
import { buildOutlines } from "../../../utils/mockupBuiltPage";
import MockupBuildImage from "./MockupBuildImage.vue";

/**
 * One image of the page picked under its caption, its changes outlined once
 * it is current; or, while there is none, why, or that it is on its way.
 */
const props = defineProps<{
  /** The caption: the app's page (`before`), or the mockup's, beside it (`after`), of a page to create (`new`) or alone (`page`). */
  caption: "before" | "after" | "new" | "page";
  /** The page's title, which the image is named by. */
  title: string;
  preview: BuildPreview;
  changes: readonly BuildPlanChange[];
  highlighted?: number;
}>();

const emit = defineEmits<{
  pick: [index: number];
  point: [index?: number];
  /** Draws the image of the app's page again. */
  retry: [];
}>();

const PREFIX = "dms.mockup.build_page";

const { t } = useI18n();

const name = computed(() => t(`${PREFIX}.image_${props.caption}`));
const outlines = computed(() => {
  const { status, capture, page } = props.preview;
  if (status !== "ready" || !capture || !page) return [];
  const side = props.caption === "before" ? "before" : "after";
  return buildOutlines(props.changes, side, page, capture);
});
const notice = computed(() => {
  const { status, capture } = props.preview;
  if (status === "ready") return undefined;
  return t(
    `${PREFIX}.preview_${status === "pending" && capture ? "updating" : status}`,
  );
});
</script>

<template>
  <figure class="min-w-0 space-y-2" :data-dms-mockup-build-image="caption">
    <figcaption class="text-muted text-sm">
      <span class="text-highlighted font-semibold">{{ name }}</span>
      {{ t(`${PREFIX}.image_${caption}_source`) }}
    </figcaption>
    <p
      v-if="notice && preview.capture"
      class="text-muted text-xs"
      role="status"
      :data-dms-mockup-build-preview-status="preview.status"
    >
      {{ notice }}
    </p>
    <MockupBuildImage
      v-if="preview.capture"
      class="border-default border-thin rounded-lg"
      :capture="preview.capture"
      :alt="`${title}, ${name}`"
      :outlines="outlines"
      :highlighted="highlighted"
      @pick="emit('pick', $event)"
      @point="emit('point', $event)"
    />
    <div
      v-else
      class="border-default bg-default text-muted border-thin flex aspect-video flex-col items-center justify-center gap-2 rounded-lg p-6 text-center text-sm"
      role="status"
      :data-dms-mockup-build-preview-status="preview.status"
    >
      <UIcon
        :name="
          preview.status === 'pending' ? 'i-ph-circle-notch' : 'i-ph-image'
        "
        class="size-5"
        :class="{
          'animate-spin motion-reduce:animate-none':
            preview.status === 'pending',
        }"
      />
      <p class="max-w-sm text-pretty">{{ notice }}</p>
      <UButton
        v-if="caption === 'before' && preview.status === 'failed'"
        size="xs"
        color="neutral"
        variant="outline"
        icon="i-ph-arrow-clockwise"
        data-dms-mockup-build-preview-retry
        @click="emit('retry')"
      >
        {{ t(`${PREFIX}.preview_retry`) }}
      </UButton>
    </div>
  </figure>
</template>
