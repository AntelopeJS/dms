<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useId,
  useTemplateRef,
} from "vue";
import type { PreviewSketch } from "../../utils/blockPreview";
import { mockupLinkOf } from "../../utils/mockupLinks";
import {
  buildSketchDocument,
  computedStyleReader,
  currentSketchScheme,
  sketchLinkHref,
  sketchSandbox,
  sketchTokensCss,
} from "../../utils/sketch";
import {
  previewSketchesFramed,
  requestPreviewPage,
} from "../../composables/block-preview/previewNavigation";
import { useSketchFit } from "../../composables/block-preview/useSketchFit";

defineOptions({ inheritAttrs: false });

/**
 * Draws a sketch node: static HTML and CSS of a part that is not a DMS block,
 * in a sandboxed frame, marked as custom so it is never mistaken for a block,
 * unless {@link previewSketchesFramed} says the page is previewed. A link of the
 * sketch to a page of the mockup opens that page in the mockup, on the row
 * `routeParams` names when it passes one. The frame takes the height of the
 * markup it shows, measured on a hidden twin frame; the sketch's `height` is
 * drawn until the first measure. The caption shows in a tooltip to the right
 * of a help icon beside the mark, and describes that icon to screen readers.
 */
const props = defineProps<{
  sketch: PreviewSketch;
  routeParams?: Record<string, string>;
}>();

const OBSERVED_ATTRIBUTES = ["class", "style"];

const { t } = useI18n();
const host = useTemplateRef<HTMLElement>("host");
const captionId = useId();
const frame = useTemplateRef<HTMLIFrameElement>("frame");
const twin = useTemplateRef<HTMLIFrameElement>("twin");
const fit = useSketchFit(twin);
const isFramed = previewSketchesFramed;
const themeRevision = ref(0);
let observer: MutationObserver | undefined;

function onMessage(event: MessageEvent): void {
  if (!frame.value || event.source !== frame.value.contentWindow) return;
  const href = sketchLinkHref(event.data);
  const link = href && mockupLinkOf(href, window.location.href);
  if (link) requestPreviewPage(link.page, link.record);
}

onMounted(() => {
  window.addEventListener("message", onMessage);
  themeRevision.value += 1;
  observer = new MutationObserver(() => {
    themeRevision.value += 1;
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: OBSERVED_ATTRIBUTES,
  });
});
onBeforeUnmount(() => {
  window.removeEventListener("message", onMessage);
  observer?.disconnect();
});

const label = computed(() => t("dms.block_preview.sketch_label"));
const srcdoc = computed(() => {
  if (themeRevision.value === 0 || !host.value) return "";
  const tokens = sketchTokensCss(
    currentSketchScheme(),
    computedStyleReader(host.value),
  );
  return buildSketchDocument(props.sketch, tokens, {
    origin: window.location.origin,
    params: props.routeParams,
  });
});
const sandbox = computed(() => sketchSandbox(props.sketch.html));
const frameHeight = computed(() => fit.height.value ?? props.sketch.height);
</script>

<template>
  <figure
    ref="host"
    class="relative m-0"
    :class="{
      'space-y-2 rounded-(--dms-radius-card) bg-[repeating-linear-gradient(-45deg,color-mix(in_srgb,var(--ui-warning)_22%,transparent)_0_6px,transparent_6px_12px)] pt-2 outline-1 -outline-offset-1 outline-(--ui-border-accented) outline-dashed':
        isFramed,
    }"
    data-dms-preview-sketch
  >
    <div
      v-if="srcdoc"
      class="pointer-events-none absolute inset-x-0 top-0 h-0 overflow-hidden"
      aria-hidden="true"
    >
      <iframe
        ref="twin"
        sandbox="allow-same-origin"
        inert
        tabindex="-1"
        referrerpolicy="no-referrer"
        class="block w-full border-0 opacity-0"
        :srcdoc="srcdoc"
        :style="{ height: `${sketch.height}px` }"
        data-dms-preview-sketch-measure
        @load="fit.onTwinLoad"
      />
    </div>
    <figcaption
      v-if="isFramed"
      class="text-muted flex items-center gap-2 font-mono text-[10.5px] font-[650] tracking-[0.08em] uppercase"
    >
      <span class="ps-2" data-dms-preview-sketch-label>{{ label }}</span>
      <template v-if="sketch.caption">
        <UTooltip :text="sketch.caption" :content="{ side: 'right' }">
          <button
            type="button"
            class="hover:text-default focus-visible:ring-primary inline-flex rounded-full focus-visible:ring-2 focus-visible:outline-none"
            :aria-label="t('dms.block_preview.sketch_caption_help')"
            :aria-describedby="captionId"
            data-dms-preview-sketch-help
          >
            <UIcon name="i-ph-question" class="size-3.5" />
          </button>
        </UTooltip>
        <span :id="captionId" class="sr-only" data-dms-preview-sketch-caption>
          {{ sketch.caption }}
        </span>
      </template>
    </figcaption>
    <iframe
      v-if="srcdoc"
      ref="frame"
      :sandbox="sandbox"
      referrerpolicy="no-referrer"
      class="bg-default block w-full rounded-md border-0"
      :title="sketch.caption || label"
      :srcdoc="srcdoc"
      :style="{ height: `${frameHeight}px` }"
      data-dms-preview-sketch-frame
    />
  </figure>
</template>
