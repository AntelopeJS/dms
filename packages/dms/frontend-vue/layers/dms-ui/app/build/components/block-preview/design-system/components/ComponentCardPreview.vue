<script setup lang="ts">
import {
  computed,
  inject,
  provide,
  onBeforeUnmount,
  onErrorCaptured,
  ref,
  useTemplateRef,
  watchEffect,
} from "vue";
import { PERIOD_IN_URL } from "../../../../composables/period/usePeriodLocation";
import { COMPONENT_PREVIEWS } from "../../../../composables/block-preview/componentPreviews";
import { shownTab } from "../../../../utils/componentSamples";
import type { ComponentCard } from "../../../../utils/designComposition";
import ComponentCardAbout from "./ComponentCardAbout.vue";

/**
 * A block card's body: the real block drawn on its sample, as a mockup page
 * draws it, once the card comes within a screen of the canvas's viewport and
 * the canvas is not zoomed out to name tiles, in its turn of the canvas's
 * mount queue, on the tab the card shows, from scratch when the tab changes.
 * Until then, and for a type with no sample or a preview that fails, its icon
 * and description, tall enough for the two lines of the card's name tile: the
 * canvas opens zoomed out to name tiles, before any preview mounts. The
 * preview takes no pointer and no focus: a click on it selects the card.
 */
const props = defineProps<{
  card: ComponentCard;
  /** The id of the tab the card shows; the first while none is picked. */
  tab: string | undefined;
}>();
const stage = inject(COMPONENT_PREVIEWS, undefined);
provide(PERIOD_IN_URL, false);
const host = useTemplateRef<HTMLElement>("host");
const sample = computed(() =>
  shownTab(stage?.samplesOf(props.card.source) ?? [], props.tab),
);
/** Unique per card and tab: the previews of one canvas share a document, and a block keys its styles by the id it is drawn under. */
const previewId = computed(
  () => `preview-${props.card.source}-${sample.value?.id}`,
);
const isNear = ref(false);
const isMounted = ref(false);
const hasFailed = ref(false);
let cancel: (() => void) | undefined;
let observer: IntersectionObserver | undefined;

watchEffect(() => {
  if (observer || !stage || !sample.value || !host.value) return;
  observer = new IntersectionObserver(
    (entries) => {
      isNear.value = entries.some((entry) => entry.isIntersecting);
    },
    { root: stage.root.value, rootMargin: "100%" },
  );
  observer.observe(host.value);
});

watchEffect(() => {
  const isWanted =
    !!stage &&
    !!sample.value &&
    !!stage.blockTypes.value &&
    isNear.value &&
    !stage.isTile.value;
  if (isMounted.value) return;
  if (!isWanted) {
    cancel?.();
    cancel = undefined;
    return;
  }
  cancel ??= stage.queue.request(() => {
    cancel = undefined;
    isMounted.value = true;
  });
});

onErrorCaptured(() => {
  hasFailed.value = true;
  return false;
});

onBeforeUnmount(() => {
  observer?.disconnect();
  cancel?.();
});
</script>

<template>
  <div
    ref="host"
    data-dms-component-card-preview
    :data-mounted="(isMounted && !hasFailed) || undefined"
  >
    <div
      v-if="isMounted && !hasFailed && sample && stage"
      class="pointer-events-none select-none"
      inert
    >
      <DmsBlockPreview
        :key="sample.id"
        :component-id="previewId"
        :tree="sample.tree"
        :block-types="stage.blockTypes.value"
      />
    </div>
    <ComponentCardAbout v-else class="min-h-24" :card="card" />
  </div>
</template>
