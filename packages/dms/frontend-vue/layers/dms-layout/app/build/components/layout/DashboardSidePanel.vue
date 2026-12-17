<script setup lang="ts">
import { useMediaQuery } from "@vueuse/core";
import type { SidePanel } from "#dms-ui/app/composables/useAppSidePanels";
import { useSidePanel } from "#dms-ui/app/composables/useSidePanel";
import { sidePanelWidthStyle } from "#dms-ui/app/entries/composables/layout/sidePanelState";
import { useSidePanelWidth } from "../../composables/layout/useSidePanelWidth";

interface Props {
  panel: SidePanel;
}

const props = defineProps<Props>();

/**
 * Every surface that keeps the panel's width free on its right, a dashboard
 * frame or the mockup page, marks itself with `data-dms-docks-side-panel`. A
 * page with no such surface, such as the bare preview a mockup draws in, shows
 * no panel.
 */
const HOST_CLASS =
  "contents [body:not(:has([data-dms-docks-side-panel]))_&]:hidden";
/**
 * From `lg` the panel is docked, fixed on the right of the window under the
 * frame's header with a resize handle on its inner edge, and the page below the
 * header shrinks next to it. It stacks above the frame, which the app draws
 * after it and keeps full width. Below `lg` the same element is a sheet over the
 * page, above a backdrop: the switch is CSS only, so crossing the breakpoint
 * never remounts the panel's component. At any size it sits left of a module's
 * rail.
 */
const DESKTOP_QUERY = "(min-width: 1024px)";
const ESCAPE_KEY = "Escape";
const PANEL_DOM_ID_PREFIX = "dms-side-panel-";

const { t } = useI18n();
const { processI18n } = useTranslation();
const isDocked = useMediaQuery(DESKTOP_QUERY);
const { close } = useSidePanel(props.panel.id);
const panelEl = ref<HTMLElement | null>(null);
const {
  width,
  bounds,
  isDragging,
  startDrag,
  drag,
  endDrag,
  resizeFromKey,
  reset,
} = useSidePanelWidth(props.panel);

const panelDomId = `${PANEL_DOM_ID_PREFIX}${props.panel.id}`;
const ariaLabel = computed(() =>
  props.panel.ariaLabel ? processI18n(props.panel.ariaLabel) : undefined,
);
const panelStyle = computed(() => sidePanelWidthStyle(width.value));
const panelComponent = computed(
  () => resolveDmsComponent(props.panel.component) ?? props.panel.component,
);

function closeSheetOnEscape(event: KeyboardEvent): void {
  if (event.key !== ESCAPE_KEY || isDocked.value) return;
  close();
}

function startHandleDrag(event: PointerEvent): void {
  const handle = event.currentTarget;
  if (!(handle instanceof HTMLElement)) return;
  handle.setPointerCapture(event.pointerId);
  const renderedWidth = panelEl.value?.getBoundingClientRect().width;
  startDrag(event, renderedWidth || width.value);
}

let focusBeforeOpen: HTMLElement | null = null;

function isFocusInside(): boolean {
  return panelEl.value?.contains(document.activeElement) ?? false;
}

onMounted(() => {
  const active = document.activeElement;
  focusBeforeOpen = active instanceof HTMLElement ? active : null;
  if (isDocked.value || isFocusInside()) return;
  panelEl.value?.focus();
});

onBeforeUnmount(() => {
  if (isFocusInside()) focusBeforeOpen?.focus();
});
</script>

<template>
  <div data-dms-side-panel-host :class="HOST_CLASS">
    <UButton
      type="button"
      color="neutral"
      variant="ghost"
      aria-hidden="true"
      tabindex="-1"
      data-dms-side-panel-backdrop
      class="bg-elevated/75 hover:bg-elevated/75 active:bg-elevated/75 fixed inset-0 z-40 rounded-none p-0 lg:hidden"
      @click="close"
    />

    <aside
      :id="panelDomId"
      ref="panelEl"
      data-dms-side-panel
      :data-dragging="isDragging || undefined"
      :aria-label="ariaLabel"
      tabindex="-1"
      class="border-default border-s-thin fixed inset-y-0 end-(--dms-side-rail-width,0px) flex w-(--dms-side-panel-width) max-w-full min-w-0 flex-col bg-(--dms-bg-sidebar) outline-none max-lg:z-50 max-lg:shadow-xl lg:top-(--dms-side-panel-top,0px) lg:z-10 lg:max-w-[60vw]"
      :style="panelStyle"
      @keydown="closeSheetOnEscape"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        tabindex="0"
        data-dms-side-panel-handle
        :aria-controls="panelDomId"
        :aria-label="t('side_panel.resize')"
        :aria-valuenow="width"
        :aria-valuemin="bounds.minWidth"
        :aria-valuemax="bounds.maxWidth"
        class="group/handle absolute inset-y-0 -start-1 z-10 hidden w-2 cursor-ew-resize touch-none outline-none select-none lg:block"
        @pointerdown="startHandleDrag"
        @pointermove="drag"
        @pointerup="endDrag"
        @pointercancel="endDrag"
        @lostpointercapture="endDrag"
        @keydown="resizeFromKey"
        @dblclick="reset"
      >
        <span
          aria-hidden="true"
          class="group-hover/handle:bg-primary group-focus-visible/handle:bg-primary absolute inset-y-0 start-1/2 w-0.5 -translate-x-1/2 transition-colors motion-reduce:transition-none"
          :class="{ 'bg-primary': isDragging }"
        />
      </div>

      <Suspense>
        <component :is="panelComponent" class="min-h-0 flex-1" />
        <template #fallback>
          <div
            role="status"
            data-dms-side-panel-loading
            class="flex min-h-0 flex-1 items-center justify-center"
          >
            <UIcon
              name="i-lucide-loader-2"
              aria-hidden="true"
              class="text-dimmed size-5 animate-spin motion-reduce:animate-none"
            />
            <span class="sr-only">{{ t("dms.a11y.loading") }}</span>
          </div>
        </template>
      </Suspense>
    </aside>
  </div>
</template>
