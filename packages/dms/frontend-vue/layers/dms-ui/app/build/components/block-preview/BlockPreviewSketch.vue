<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import vocabulary from "virtual:dms-design/public";
import { PREVIEW_VARIABLES_ATTRIBUTE } from "../../composables/block-preview/previewVariables";
import type { PreviewSketch } from "../../utils/blockPreview";
import { designRevision } from "../../utils/designRevision";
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
 * A link of the sketch to a page of the mockup opens it in the window holding
 * the dashboard, on the row `routeParams` names when it passes one. The frame
 * is drawn again when the dashboard's theme switches, and in development when
 * a change to the project's `design/` is applied.
 */
const props = defineProps<{
  sketch: PreviewSketch;
  routeParams?: Record<string, string>;
}>();

const OBSERVED_ATTRIBUTES = ["class", "style", PREVIEW_VARIABLES_ATTRIBUTE];

const { t } = useI18n();
const host = useTemplateRef<HTMLElement>("host");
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
watch(designRevision, () => {
  themeRevision.value += 1;
});

const label = computed(() => t("dms.block_preview.sketch_label"));
const drawn = computed(() => {
  if (themeRevision.value === 0 || !host.value) return undefined;
  const tokens = sketchTokensCss(
    currentSketchScheme(),
    computedStyleReader(host.value),
    vocabulary,
  );
  const { origin } = window.location;
  const srcdoc = buildSketchDocument(props.sketch, tokens, {
    origin,
    params: props.routeParams,
  });
  return { srcdoc, sandbox: sketchSandbox(srcdoc, origin) };
});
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
      <span data-dms-preview-sketch-label>{{ label }}</span>
      <span
        v-if="sketch.caption"
        class="font-sans text-xs font-normal tracking-normal normal-case"
        data-dms-preview-sketch-caption
      >
        {{ sketch.caption }}
      </span>
    </figcaption>
    <iframe
      v-if="drawn"
      :sandbox="drawn.sandbox"
      referrerpolicy="no-referrer"
      class="bg-default block w-full rounded-md border-0"
      :title="sketch.caption || label"
      :srcdoc="drawn.srcdoc"
      :style="{ height: `${sketch.height}px` }"
    />
  </figure>
</template>
