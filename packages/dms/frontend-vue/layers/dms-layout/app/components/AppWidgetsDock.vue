<script setup lang="ts">
import { ref } from "vue";
import { isNumber } from "#dms-core/app/utils/type-check";
import BlockPreviewSketch from "#dms-ui/app/entries/components/block-preview/BlockPreviewSketch";
import { PREVIEW_NAVIGATION_ATTRIBUTE } from "#dms-ui/app/entries/composables/block-preview/previewNavigation";
import type {
  PreviewNavigation,
  PreviewSketch,
} from "#dms-ui/app/entries/utils/blockPreview";
import { widgetBelongsTo } from "#dms-ui/app/entries/utils/mockupModuleNavigation";
import { type AppWidget, useAppWidgets } from "../composables/useAppWidgets";

const LAUNCHER_ICON = "i-ph-squares-four-light";
const CHIP_CLASS =
  "border-accented bg-default text-muted hover:bg-default active:bg-default focus-visible:bg-default focus-visible:ring-primary group-hover/widget:text-highlighted group-focus-within/widget:text-highlighted flex size-10 items-center justify-center rounded-lg border-thin p-0 font-normal opacity-50 shadow-(--dms-shadow-pop) transition-all duration-200 group-focus-within/widget:scale-105 group-focus-within/widget:opacity-100 group-hover/widget:scale-105 group-hover/widget:opacity-100 focus:outline-none focus-visible:ring-2 motion-reduce:transition-none";
const CHIP_UI = { leadingIcon: "size-5" };
const POPOVER_CONTENT = { side: "right", align: "end", sideOffset: 8 } as const;
const POPOVER_UI = { content: "w-80 max-w-[calc(100vw-1rem)]" };
const navigationAttribute = { [PREVIEW_NAVIGATION_ATTRIBUTE]: "" };

/**
 * Drawn in the `#footer` slot of the dashboard panel, whose root is `relative`,
 * so the dock anchors to the content panel and does not scroll with the body.
 * Hidden below `sm`: there the chips sat over what a page pins to its bottom
 * edge (a table's item count, a form's save bar), and hover-to-unfold has no
 * touch equivalent.
 *
 * Given a mockup's `navigation`, the dock is the viewer's: the widgets the
 * installed modules registered, except those of a module the mockup lacks
 * (`absentModules`), then the chips the spec adds (`dockWidgets`), each with a
 * sketch for its card and, when it has one, a sketch its click opens in a
 * popover beside the chip.
 */
const props = defineProps<{ navigation?: PreviewNavigation }>();

const { widgets } = useAppWidgets();

const { t } = useI18n();
const { processI18n } = useTranslation();

/** A chip of the dock: a registered widget (`body`, and `onSelectEvent` for a click) or one the mockup adds (`sketch`, and `popover` for a click). */
interface DockChip {
  id: string;
  icon: string;
  title: string;
  dotted: boolean;
  body?: string;
  onSelectEvent?: string;
  sketch?: PreviewSketch;
  popover?: PreviewSketch;
}

function absentWidget(widget: AppWidget): boolean {
  return (props.navigation?.absentModules ?? []).some((id) =>
    widgetBelongsTo(widget, id),
  );
}

const chips = computed((): DockChip[] => [
  ...widgets.value
    .filter((widget) => !absentWidget(widget))
    .map((widget) => ({
      id: widget.id,
      icon: widget.icon,
      title: processI18n(widget.label),
      dotted: widget.badge === "dot",
      body: widget.body,
      onSelectEvent: widget.onSelectEvent,
    })),
  ...(props.navigation?.dockWidgets ?? []).map((widget) => ({
    id: widget.id,
    icon: widget.icon,
    title: widget.label,
    dotted: widget.badge === "dot",
    sketch: widget,
    popover: widget.popover,
  })),
]);

/**
 * Below `xl`, where the page gutter is narrow, several widgets fold behind a
 * single launcher chip that unfolds the stack on hover or focus (a tap focuses
 * it), so the dock covers one chip of the page instead of a column of them.
 */
const folds = computed(() => chips.value.length > 1);
const launcherDotted = computed(() => chips.value.some((chip) => chip.dotted));

/** The chip whose popover is open: its card stays folded meanwhile. */
const openChip = ref<string>();

function withAttention(label: string, dotted: boolean): string {
  return dotted ? t("widgets_dock.attention", { label }) : label;
}

const launcherLabel = computed(() =>
  withAttention(t("widgets_dock.show"), launcherDotted.value),
);

function chipButton(chip: DockChip) {
  return {
    type: "button",
    color: "neutral",
    variant: "ghost",
    icon: chip.icon,
    "aria-label": withAttention(chip.title, chip.dotted),
    title: chip.title,
    class: [
      CHIP_CLASS,
      chip.onSelectEvent || chip.popover ? "cursor-pointer" : "cursor-default",
    ],
    ui: CHIP_UI,
    ...(chip.sketch && {
      ...navigationAttribute,
      "data-dms-preview-dock-widget": chip.id,
    }),
  } as const;
}

function select(chip: DockChip, event: MouseEvent): void {
  if (!chip.onSelectEvent) return;
  const clicks = useDmsState<number>(chip.onSelectEvent, () => 0);
  clicks.value = isNumber(clicks.value) ? clicks.value + 1 : 1;
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.blur();
}
</script>

<template>
  <div
    v-if="chips.length"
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
      class="border-accented bg-default text-muted hover:bg-default active:bg-default focus-visible:bg-default focus-visible:ring-primary group-hover/dock:text-highlighted group-focus-within/dock:text-highlighted border-thin pointer-events-auto flex size-10 items-center justify-center rounded-lg p-0 font-normal opacity-50 shadow-(--dms-shadow-pop) transition-all duration-200 group-focus-within/dock:opacity-100 group-hover/dock:opacity-100 focus:outline-none focus-visible:ring-2 motion-reduce:transition-none xl:hidden"
      :ui="{ leadingIcon: 'size-5' }"
    />
    <span
      v-if="folds && launcherDotted"
      data-widget-dot="launcher"
      class="bg-primary rounded-pill pointer-events-none absolute bottom-8.5 left-8.5 size-2 ring-2 ring-(--ui-bg) xl:hidden"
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
        v-for="chip in chips"
        :key="chip.id"
        class="group/widget pointer-events-auto relative flex items-center"
      >
        <UPopover
          v-if="chip.popover"
          :open="openChip === chip.id"
          :content="POPOVER_CONTENT"
          :ui="POPOVER_UI"
          @update:open="openChip = $event ? chip.id : undefined"
        >
          <UButton v-bind="chipButton(chip)" />
          <template #content>
            <BlockPreviewSketch :sketch="chip.popover" />
          </template>
        </UPopover>
        <UButton
          v-else
          v-bind="chipButton(chip)"
          @click="select(chip, $event)"
        />
        <span
          v-if="chip.dotted"
          data-widget-dot="chip"
          class="bg-primary rounded-pill pointer-events-none absolute -top-0.5 left-8.5 size-2 ring-2 ring-(--ui-bg)"
        />

        <div
          class="pointer-events-none invisible absolute bottom-0 left-full z-10 -translate-x-2 pl-2 opacity-0 transition-all duration-200 ease-out group-focus-within/widget:pointer-events-auto group-focus-within/widget:visible group-focus-within/widget:translate-x-0 group-focus-within/widget:opacity-100 group-hover/widget:pointer-events-auto group-hover/widget:visible group-hover/widget:translate-x-0 group-hover/widget:opacity-100 motion-reduce:transition-none"
          :class="openChip === chip.id && 'hidden'"
        >
          <div
            class="dms-widget-card border-accented bg-default border-thin relative w-max max-w-[min(24rem,calc(100vw-4.5rem))] rounded-(--dms-radius-card) shadow-[var(--shadow-lg),var(--dms-halo-accent)]"
          >
            <div v-if="chip.sketch" class="w-80">
              <BlockPreviewSketch :sketch="chip.sketch" />
            </div>
            <component :is="chip.body" v-else />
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
