<script setup lang="ts">
import { computed } from "vue";
import type { PreviewRect } from "../../../utils/blockPreviewMessages";
import { BUILD_CHANGE_LOOK } from "../../../utils/mockupBuildPlan";
import type { BuildOutline } from "../../../utils/mockupBuiltPage";
import type { PageCapture } from "../../../utils/mockupCaptures";
import {
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
} from "../../../utils/mockupOverview";

/**
 * The image of a page, cut to the page's own content, without the dashboard
 * drawn around it, and an outline on each block a build adds, changes or
 * removes, which can be clicked.
 */
const props = defineProps<{
  capture: PageCapture;
  /** What the image shows; empty for one beside its title. */
  alt: string;
  outlines?: readonly BuildOutline[];
  /** The change pointed at in the list of changes, by its place there. */
  highlighted?: number;
}>();

const emit = defineEmits<{ pick: [index: number]; point: [index?: number] }>();

/** How far an outline stands off its block, in the page's own pixels. */
const OUTLINE_GAP = 6;

/** What the image keeps around the page's content, in the page's own pixels, where the outlines of its outer blocks show. */
const CONTENT_MARGIN = 24;

const { t } = useI18n();

const box = computed((): PreviewRect => {
  const { content, height: pageHeight = OVERVIEW_MIN_HEIGHT } = props.capture;
  if (!content) {
    return { x: 0, y: 0, width: OVERVIEW_FRAME_WIDTH, height: pageHeight };
  }
  const x = Math.max(0, content.x - CONTENT_MARGIN);
  const y = Math.max(0, content.y - CONTENT_MARGIN);
  const right = content.x + content.width + CONTENT_MARGIN;
  const bottom = content.y + content.height + CONTENT_MARGIN;
  return {
    x,
    y,
    width: Math.min(OVERVIEW_FRAME_WIDTH, right) - x,
    height: Math.min(pageHeight, bottom) - y,
  };
});
/** The outlines, the widest first, so one inside another stays on top of it. */
const drawn = computed(() =>
  [...(props.outlines ?? [])].sort(
    (left, right) =>
      right.rect.width * right.rect.height - left.rect.width * left.rect.height,
  ),
);

/** Places a box of the page over the image, whatever the size it shows at. */
function placed({ x, y, width, height }: PreviewRect, gap = 0) {
  const share = (length: number, whole: number) => `${(length / whole) * 100}%`;
  const { value: frame } = box;
  return {
    left: share(x - gap - frame.x, frame.width),
    top: share(y - gap - frame.y, frame.height),
    width: share(width + gap * 2, frame.width),
    height: share(height + gap * 2, frame.height),
  };
}
const imageStyle = computed(() => {
  const { height: _height, ...style } = placed({
    x: 0,
    y: 0,
    width: OVERVIEW_FRAME_WIDTH,
    height: 0,
  });
  return style;
});
</script>

<template>
  <div
    class="bg-default relative overflow-hidden"
    :style="{ aspectRatio: `${box.width} / ${box.height}` }"
  >
    <img
      :src="capture.url"
      :alt="alt"
      decoding="async"
      draggable="false"
      class="absolute max-w-none select-none"
      :style="imageStyle"
    />
    <DmsRowButton
      v-for="{ index, kind, rect } in drawn"
      :key="index"
      class="border-thick absolute items-start justify-end rounded-sm hover:bg-transparent"
      :class="[
        BUILD_CHANGE_LOOK[kind].outline,
        { 'ring-primary ring-2': highlighted === index },
      ]"
      :style="placed(rect, OUTLINE_GAP)"
      tabindex="-1"
      aria-hidden="true"
      :data-dms-mockup-build-outline="index"
      :data-dms-mockup-build-outline-kind="kind"
      @click="emit('pick', index)"
      @pointerenter="emit('point', index)"
      @pointerleave="emit('point')"
    >
      <span
        class="text-2xs rounded-bl-sm px-1.5 font-semibold"
        :class="BUILD_CHANGE_LOOK[kind].badge"
      >
        {{ t(`dms.mockup.build_page.${kind}`) }}
      </span>
    </DmsRowButton>
  </div>
</template>
