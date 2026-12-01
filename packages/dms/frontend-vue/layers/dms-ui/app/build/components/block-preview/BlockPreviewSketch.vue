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
import {
  buildSketchDocument,
  computedStyleReader,
  currentSketchScheme,
  sketchSandbox,
  sketchTokensCss,
} from "../../utils/sketch";

defineOptions({ inheritAttrs: false });

/**
 * Draws a sketch node: static HTML and CSS of a part that is not a DMS block,
 * in a sandboxed frame, marked as custom so it is never mistaken for a block.
 * Its caption shows in a tooltip to the right of a help icon beside the mark,
 * and describes that icon to screen readers. A link of the sketch to a page of
 * the mockup opens it in the window holding the dashboard, on the row
 * `routeParams` names when it passes one.
 */
const props = defineProps<{
  sketch: PreviewSketch;
  routeParams?: Record<string, string>;
}>();

const OBSERVED_ATTRIBUTES = ["class", "style"];

const { t } = useI18n();
const host = useTemplateRef<HTMLElement>("host");
const captionId = useId();
const themeRevision = ref(0);
let observer: MutationObserver | undefined;

onMounted(() => {
  themeRevision.value += 1;
  observer = new MutationObserver(() => {
    themeRevision.value += 1;
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: OBSERVED_ATTRIBUTES,
  });
});
onBeforeUnmount(() => observer?.disconnect());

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
</script>

<template>
  <figure
    ref="host"
    class="m-0 space-y-2 rounded-(--dms-radius-card) bg-[repeating-linear-gradient(-45deg,color-mix(in_srgb,var(--ui-warning)_22%,transparent)_0_6px,transparent_6px_12px)] pt-2 outline-1 -outline-offset-1 outline-(--ui-border-accented) outline-dashed"
    data-dms-preview-sketch
  >
    <figcaption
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
      :sandbox="sandbox"
      referrerpolicy="no-referrer"
      class="bg-default block w-full rounded-md border-0"
      :title="sketch.caption || label"
      :srcdoc="srcdoc"
      :style="{ height: `${sketch.height}px` }"
    />
  </figure>
</template>
