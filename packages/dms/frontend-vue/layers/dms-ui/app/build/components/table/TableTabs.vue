<script setup lang="ts">
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";
import { MONO_BADGE } from "../../atoms/badge";
import { readableNumberFormat } from "#dms-core/app/utils/formatter";
import { onMounted, ref, useTemplateRef } from "vue";
import { useResizeObserver } from "@vueuse/core";
import { tv } from "tailwind-variants";
import ULink from "@nuxt/ui/components/Link.vue";
import { toneTextClass, uiColorVar } from "../../utils/tone";
import { safeLinkTarget } from "../../utils/link";
import { publicComponent } from "../../registry/publicComponent";
import { PREVIEW_LOCK_ICON } from "../../utils/permissionPreview";

export interface TableTabItem {
  id: string;
  label: string;
  count?: number;
  /** The count is still loading: a placeholder holds its place. */
  countPending?: boolean;
  icon?: string;
  textColor?: string;
  iconColor?: string;
  /** Link tab: the page it opens; never the active tab. */
  to?: string;
  /**
   * "Preview as role" only: the previewed role could not open the linked
   * page, so the tab is drawn hatched and locked.
   */
  previewLocked?: boolean;
  /**
   * "Preview as role" only: the previewed role opens the linked page without
   * some of its blocks or actions, so the tab is drawn with the orange hatch
   * and lock. Ignored on a locked tab.
   */
  previewPartial?: boolean;
  /** Tone of a status dot drawn before the label. */
  dot?: string;
  /** Colors the icon and the counter. */
  tone?: string;
  /** The tab's state was changed since it was opened (a view). */
  modified?: boolean;
}

interface Props {
  tabs: TableTabItem[];
  /**
   * Drawn inside the table's header band (no caption): no rule or gutter of
   * its own, full band height, the underline on the band's bottom rule.
   */
  inline?: boolean;
  /** Accessible name of the tab strip. */
  label?: string;
}

const props = defineProps<Props>();
const activeId = defineModel<string>({ required: true });

const theme = tv({
  slots: {
    root: "no-scrollbar flex gap-5 overflow-x-auto border-b border-default px-4.5",
    tab: "relative inline-flex h-[38px] shrink-0 items-center gap-1.5 px-0.5 text-md transition-colors [&>svg]:size-3.5",
    label: "",
    count: "bg-elevated text-2xs font-semibold tabular-nums text-dimmed",
    countPlaceholder: "h-[17px] w-[18px] rounded-sm",
    dot: "size-1.5 shrink-0 rounded-full bg-current",
    modified: "size-1.5 shrink-0 rounded-full bg-warning",
  },
  variants: {
    active: {
      true: {
        tab: "font-semibold text-highlighted after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-t-xs after:bg-primary",
        count: "bg-primary/10 text-primary",
      },
      false: {
        tab: "font-medium text-muted hover:text-highlighted",
      },
    },
    inline: {
      true: {
        root: "me-auto max-w-full shrink-0 self-stretch border-b-0 px-0",
        tab: "h-11",
      },
    },

    previewLocked: {
      true: {
        tab: "px-1.5 text-muted dms-hatch-locked",
      },
    },

    previewPartial: {
      true: {
        tab: "px-1.5 dms-hatch-partial",
      },
    },
  },
});

const uiVariant = atomTheme("tableTabs", theme);

const countBadge = atomTheme("badge", MONO_BADGE)({ variant: "chip" });
const ui = computed(() => uiVariant({ inline: props.inline }));

const DmsAutoLink = publicComponent("DmsAutoLink");

const renderedTabs = computed(() =>
  props.tabs.map((tab) => ({ tab, link: safeLinkTarget(tab.to) })),
);

const isActive = (tab: TableTabItem): boolean =>
  !tab.to && tab.id === activeId.value;

const currentValue = computed(() =>
  props.tabs.some((tab) => tab.to) ? "page" : "true",
);

const onTabClick = (tab: TableTabItem) => {
  if (tab.to) return;
  activeId.value = tab.id;
};

const FADE_EDGE = "24px";
const navRef = useTemplateRef<HTMLElement>("nav");
const fadeStart = ref(false);
const fadeEnd = ref(false);
const syncFades = () => {
  const nav = navRef.value;
  if (!nav) return;
  fadeStart.value = nav.scrollLeft > 1;
  fadeEnd.value = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1;
};
useResizeObserver(navRef, syncFades);
onMounted(syncFades);
const fadeStyle = computed(() => {
  if (!fadeStart.value && !fadeEnd.value) return undefined;
  const start = fadeStart.value ? "transparent" : "var(--ui-bg)";
  const end = fadeEnd.value ? "transparent" : "var(--ui-bg)";
  return {
    maskImage: `linear-gradient(to right, ${start}, var(--ui-bg) ${FADE_EDGE}, var(--ui-bg) calc(100% - ${FADE_EDGE}), ${end})`,
  };
});

const { locale, t } = useI18n();
const countFormat = computed(() => readableNumberFormat(locale.value));
</script>

<template>
  <nav
    v-if="props.tabs.length > 0"
    ref="nav"
    :class="ui.root()"
    v-bind="atomMarker({ tableTabs: 'default' })"
    :style="fadeStyle"
    :aria-label="props.label"
    @scroll.passive="syncFades"
  >
    <component
      :is="link ? DmsAutoLink : ULink"
      v-for="{ tab, link } in renderedTabs"
      :key="tab.id"
      v-bind="link ? { to: link } : { raw: true }"
      :class="
        ui.tab({
          active: isActive(tab),
          previewLocked: !!tab.previewLocked,
          previewPartial: !tab.previewLocked && !!tab.previewPartial,
        })
      "
      :aria-current="isActive(tab) ? currentValue : undefined"
      @click="onTabClick(tab)"
    >
      <span
        v-if="tab.dot"
        aria-hidden="true"
        :class="[ui.dot(), toneTextClass(tab.dot)]"
      />
      <UIcon
        v-if="tab.icon"
        :name="tab.icon"
        :class="tab.tone && !isActive(tab) ? toneTextClass(tab.tone) : ''"
        :style="
          tab.iconColor && !isActive(tab)
            ? { color: uiColorVar(tab.iconColor) }
            : undefined
        "
      />
      <span
        :class="ui.label()"
        :style="
          tab.textColor && !isActive(tab)
            ? { color: uiColorVar(tab.textColor) }
            : undefined
        "
      >
        {{ tab.label }}
      </span>
      <USkeleton
        v-if="tab.countPending"
        :aria-label="t('dms.a11y.loading')"
        aria-hidden="true"
        :class="ui.countPlaceholder()"
      />
      <span
        v-else-if="tab.count !== undefined"
        :class="[
          countBadge.base({ class: ui.count({ active: isActive(tab) }) }),
          tab.tone && !isActive(tab) ? toneTextClass(tab.tone) : '',
        ]"
        v-bind="atomMarker({ badge: 'chip' })"
      >
        {{ countFormat.format(tab.count) }}
      </span>
      <span
        v-if="tab.modified"
        :title="t('dms.table.views.modified')"
        :class="ui.modified()"
      />
      <UIcon
        v-if="tab.previewLocked"
        :name="PREVIEW_LOCK_ICON"
        class="text-error"
      />
      <UIcon
        v-else-if="tab.previewPartial"
        :name="PREVIEW_LOCK_ICON"
        class="text-warning"
      />
    </component>
  </nav>
</template>
