<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import CalendarLegend from "./CalendarLegend.vue";
import CalendarMiniCalendar from "./CalendarMiniCalendar.vue";
import CalendarResourceList from "./CalendarResourceList.vue";
import CalendarUpcoming from "./CalendarUpcoming.vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { isResourceView } from "../../composables/calendar/calendarRange";
import type {
  ResolvedCalendarLegend,
  ResolvedCalendarSidebar,
} from "../../composables/calendar/calendarShell";
import type { CalendarSidebarSection } from "../../../types/calendar.generated";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The column beside the views (left or right), its sections in order: mini
 * calendar, categories legend, resources (in a `resources` or `timeline` view),
 * upcoming, tip. In a compact container it is a
 * modal sheet over the calendar (focus kept inside, given back on closing),
 * closed by its X, Esc, a click beside it, or once a day is picked or an
 * event opened; it fades out of the way while an event is dragged.
 */
interface CalendarSidebarProps {
  sidebar: ResolvedCalendarSidebar;
  sections: CalendarSidebarSection[];
  legend: ResolvedCalendarLegend | null;
  mode: "column" | "overlay";
  /** A drag is under way: the sheet lets the pointer reach the views. */
  dragging?: boolean;
}

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<CalendarSidebarProps>(), {
  dragging: false,
});
const emit = defineEmits<{ close: []; fold: [] }>();

const ctx = useCalendarContext();
const { t } = useI18n();
const { processText } = useComposedText();

const isOverlay = computed(() => props.mode === "overlay");
const showsResources = computed(
  () => isResourceView(ctx.view.value.type) && ctx.resources.value.length > 0,
);
const isRight = computed(() => props.sidebar.position === "right");
const width = computed(() => `${props.sidebar.width}px`);
const tip = computed(() =>
  props.sidebar.tip ? processText(props.sidebar.tip) : "",
);
const asideClass = computed(() => {
  if (!isOverlay.value)
    return [
      "border-default",
      isRight.value ? "order-last border-s-thin" : "border-e-thin",
    ];
  return [
    "border-default absolute inset-y-0 z-40 max-w-[85%] shadow-xl",
    isRight.value ? "end-0 border-s-thin" : "start-0 border-e-thin",
    props.dragging && "pointer-events-none opacity-0",
  ];
});

const panelEl = ref<HTMLElement | null>(null);
let returnFocus: HTMLElement | null = null;
onMounted(async () => {
  if (!isOverlay.value) return;
  returnFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  await nextTick();
  panelEl.value?.focus();
});
onBeforeUnmount(() => {
  if (returnFocus?.isConnected) returnFocus.focus();
});

watch([ctx.anchor, ctx.details], () => {
  if (isOverlay.value) emit("close");
});

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

function trapTab(event: KeyboardEvent): void {
  if (!isOverlay.value || event.key !== "Tab" || !panelEl.value) return;
  const items = [...panelEl.value.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const first = items[0];
  const last = items.at(-1);
  if (!first || !last) return;
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === panelEl.value)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}
</script>

<template>
  <div
    v-if="isOverlay && !props.dragging"
    class="bg-default/60 absolute inset-0 z-30 backdrop-blur-(--dms-blur-veil)"
    data-calendar-sidebar-backdrop
    @click="emit('close')"
  />
  <aside
    v-bind="$attrs"
    ref="panelEl"
    :aria-label="t('dms.calendar.sidebar.label')"
    :role="isOverlay ? 'dialog' : undefined"
    :aria-modal="isOverlay || undefined"
    :tabindex="isOverlay ? -1 : undefined"
    :data-calendar-sidebar="props.mode"
    :data-position="props.sidebar.position"
    :class="[
      'bg-default flex min-h-0 shrink-0 flex-col gap-5 overflow-y-auto p-4 outline-none [&>*]:shrink-0',
      asideClass,
    ]"
    :style="{ width }"
    @keydown.esc.stop="isOverlay && emit('close')"
    @keydown="trapTab"
  >
    <div class="-mb-3 flex justify-end">
      <UButton
        :icon="isOverlay ? 'i-ph-x' : 'i-ph-sidebar-simple'"
        size="xs"
        color="neutral"
        variant="ghost"
        :aria-label="
          isOverlay
            ? t('dms.calendar.sidebar.close')
            : t('dms.calendar.sidebar.fold')
        "
        @click="isOverlay ? emit('close') : emit('fold')"
      />
    </div>
    <template v-for="section in props.sections" :key="section">
      <CalendarMiniCalendar
        v-if="section === 'miniCalendar'"
        @picked="isOverlay && emit('close')"
      />
      <CalendarLegend
        v-else-if="section === 'categories' && props.legend"
        :legend="props.legend"
        layout="list"
      />
      <CalendarResourceList
        v-else-if="section === 'resources' && showsResources"
      />
      <CalendarUpcoming v-else-if="section === 'upcoming'" />
      <p
        v-else-if="section === 'tip' && tip"
        class="text-muted bg-elevated/60 flex gap-2 rounded-md p-2.5 text-xs"
        data-calendar-tip
      >
        <UIcon name="i-ph-lightbulb" class="text-warning size-4 shrink-0" />
        <span>{{ tip }}</span>
      </p>
    </template>
  </aside>
</template>
