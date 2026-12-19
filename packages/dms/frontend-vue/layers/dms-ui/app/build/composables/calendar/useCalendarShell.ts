import { computed, ref, watch } from "vue";
import type { CalendarContext, CalendarOptions } from "./calendarModel";
import {
  legendPlacement,
  resolveShellLayout,
  resolveSidebar,
  resolveToolbar,
} from "./calendarShell";

/** The shell of the calendar `ctx`, built from the block's options. */
export function useCalendarShell(ctx: CalendarContext, props: CalendarOptions) {
  const toolbar = computed(() => resolveToolbar(props.toolbar));
  const sidebar = computed(() => resolveSidebar(props.sidebar));
  const sections = computed(() => sidebar.value?.sections ?? []);
  const legend = computed(() =>
    legendPlacement(
      ctx.categories.value.length,
      sections.value.includes("categories"),
    ),
  );

  const overlayOpen = ref(false);
  watch(ctx.compact, (compact) => {
    if (!compact) overlayOpen.value = false;
  });

  const requestedDetails = computed(
    () =>
      ctx.details.value?.container ??
      props.editing?.details?.container ??
      "drawer",
  );
  const layout = computed(() =>
    resolveShellLayout({
      width: ctx.width.value,
      compact: ctx.compact.value,
      sidebar: sidebar.value,
      sidebarOpen: ctx.sidebarOpen.value,
      overlayOpen: overlayOpen.value,
      details: requestedDetails.value,
      viewCount: ctx.views.value.length,
      viewSwitcher: Boolean(toolbar.value?.viewSwitcher),
    }),
  );
  const sidebarShown = computed(
    () =>
      layout.value.sidebar === "column" || layout.value.sidebar === "overlay",
  );

  function toggleSidebar(): void {
    if (ctx.compact.value) overlayOpen.value = !overlayOpen.value;
    else ctx.sidebarOpen.value = !ctx.sidebarOpen.value;
  }

  return {
    toolbar,
    sidebar,
    sections,
    legend,
    layout,
    overlayOpen,
    sidebarShown,
    toggleSidebar,
  };
}
