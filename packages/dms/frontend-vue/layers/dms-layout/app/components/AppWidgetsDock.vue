<script setup lang="ts">
import { isNumber } from "#dms-core/app/utils/type-check";

const LAUNCHER_ICON = "i-ph-squares-four-light";

/**
 * Drawn in the `#footer` slot of the dashboard panel, whose root is `relative`,
 * so the dock anchors to the content panel and does not scroll with the body.
 * Hidden below `sm`: there the chips sat over what a page pins to its bottom
 * edge (a table's item count, a form's save bar), and hover-to-unfold has no
 * touch equivalent.
 */
const { widgets } = useAppWidgets();

const { t } = useI18n();
const { processI18n } = useTranslation();

/**
 * Below `xl`, where the page gutter is narrow, several widgets fold behind a
 * single launcher chip that unfolds the stack on hover or focus (a tap focuses
 * it), so the dock covers one chip of the page instead of a column of them.
 */
const folds = computed(() => widgets.value.length > 1);
const launcherDotted = computed(() =>
  widgets.value.some((widget) => widget.badge === "dot"),
);

function withAttention(label: string, dotted: boolean): string {
  return dotted ? t("widgets_dock.attention", { label }) : label;
}

function chipLabel(widget: AppWidget): string {
  return withAttention(processI18n(widget.label), widget.badge === "dot");
}

const launcherLabel = computed(() =>
  withAttention(t("widgets_dock.show"), launcherDotted.value),
);

function select(widget: AppWidget, event: MouseEvent): void {
  if (!widget.onSelectEvent) return;
  const clicks = useDmsState<number>(widget.onSelectEvent, () => 0);
  clicks.value = isNumber(clicks.value) ? clicks.value + 1 : 1;
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
}
</script>

<template>
  <div
    v-if="widgets.length"
    class="group/dock pointer-events-none absolute bottom-2.5 left-2.5 z-40 hidden flex-col-reverse items-start sm:flex"
  >
    <UButton
      v-if="folds"
      type="button"
      color="neutral"
      variant="ghost"
      :icon="LAUNCHER_ICON"
      :aria-label="launcherLabel"
      :title="t('widgets_dock.show')"
      class="border-accented bg-default text-muted hover:bg-default active:bg-default focus-visible:bg-default focus-visible:ring-primary group-hover/dock:text-highlighted group-focus-within/dock:text-highlighted pointer-events-auto flex size-10 items-center justify-center rounded-lg border p-0 font-normal opacity-50 shadow-lg transition-all duration-200 group-focus-within/dock:opacity-100 group-hover/dock:opacity-100 focus:outline-none focus-visible:ring-2 motion-reduce:transition-none xl:hidden"
      :ui="{ leadingIcon: 'size-5' }"
    />
    <span
      v-if="folds && launcherDotted"
      data-widget-dot="launcher"
      class="bg-primary pointer-events-none absolute bottom-8.5 left-8.5 size-2 rounded-full ring-2 ring-(--ui-bg) xl:hidden"
    />

    <!-- The stack's own bottom padding (not a gap) bridges it to the
         launcher, so the pointer never crosses a dead strip that would fold
         it again. -->
    <div
      class="flex flex-col-reverse items-start gap-2"
      :class="
        folds &&
        'max-xl:pointer-events-auto max-xl:hidden max-xl:pb-2 max-xl:group-focus-within/dock:flex max-xl:group-hover/dock:flex'
      "
    >
      <div
        v-for="widget in widgets"
        :key="widget.id"
        class="group/widget pointer-events-auto relative flex items-center"
      >
        <UButton
          type="button"
          color="neutral"
          variant="ghost"
          :icon="widget.icon"
          :aria-label="chipLabel(widget)"
          :title="processI18n(widget.label)"
          class="border-accented bg-default text-muted hover:bg-default active:bg-default focus-visible:bg-default focus-visible:ring-primary group-hover/widget:text-highlighted group-focus-within/widget:text-highlighted flex size-10 items-center justify-center rounded-lg border p-0 font-normal opacity-50 shadow-lg transition-all duration-200 group-focus-within/widget:scale-105 group-focus-within/widget:opacity-100 group-hover/widget:scale-105 group-hover/widget:opacity-100 focus:outline-none focus-visible:ring-2 motion-reduce:transition-none"
          :class="widget.onSelectEvent ? 'cursor-pointer' : 'cursor-default'"
          :ui="{ leadingIcon: 'size-5' }"
          @click="select(widget, $event)"
        />
        <span
          v-if="widget.badge === 'dot'"
          data-widget-dot="chip"
          class="bg-primary pointer-events-none absolute -top-0.5 left-8.5 size-2 rounded-full ring-2 ring-(--ui-bg)"
        />

        <div
          class="pointer-events-none invisible absolute bottom-0 left-full z-10 -translate-x-2 pl-2 opacity-0 transition-all duration-200 ease-out group-focus-within/widget:pointer-events-auto group-focus-within/widget:visible group-focus-within/widget:translate-x-0 group-focus-within/widget:opacity-100 group-hover/widget:pointer-events-auto group-hover/widget:visible group-hover/widget:translate-x-0 group-hover/widget:opacity-100 motion-reduce:transition-none"
        >
          <div
            class="dms-widget-card border-accented bg-default relative w-max max-w-[min(24rem,calc(100vw-4.5rem))] rounded-(--dms-radius-card) border shadow-[var(--shadow-lg),var(--dms-halo-accent)]"
          >
            <component :is="widget.body" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dms-widget-card::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
}

.group\/widget:hover .dms-widget-card::after,
.group\/widget:focus-within .dms-widget-card::after {
  animation: dms-widget-frame-in 0.4s ease-out;
}

@keyframes dms-widget-frame-in {
  0% {
    outline: 0 solid
      color-mix(in oklab, var(--ui-primary, currentColor) 55%, transparent);
  }
  100% {
    outline: 6px solid transparent;
  }
}

@media (prefers-reduced-motion: reduce) {
  .group\/widget:hover .dms-widget-card::after,
  .group\/widget:focus-within .dms-widget-card::after {
    animation: none;
  }
}
</style>
