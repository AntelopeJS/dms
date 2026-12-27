<script setup lang="ts">
import { onMounted, watch } from "vue";
import { ownValue } from "#dms-core/app/utils/own-value";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import { readableNumberFormat } from "#dms-core/app/utils/formatter";
import type { TabProps } from "../../composables/tab/types";
import { type TabBadges, TabVariant } from "../../composables/tab/types/props";
import { useChartFetch } from "../../composables/chart/useChartFetch";
import { confirmLeave } from "../../build/composables/unsaved-changes/registry";
import { useDragScroll } from "../../build/composables/scroll/useDragScroll";
import { useComposedText } from "../../../../dms-core/app/composables/translation/useComposedText";
import type { BadgeProps } from "@nuxt/ui";

const { processI18n } = useTranslation();
const { processText } = useComposedText();

const props = withDefaults(defineProps<TabProps>(), {
  items: () => [],

  color: Color.neutral,
  size: Size.medium,
  variant: TabVariant.pill,
  orientation: AxeOrientation.horizontal,
  unmountOnHide: true,
  persistState: false,
  stateKey: "tab",
  badgesUrl: undefined,
  realtimeTopic: undefined,
  fit: false,
});

const { state: watchState } = useWatch(
  props.watchActions || [],
  props.componentId,
);
const { data: fetchedBadges } = useChartFetch<TabBadges>({
  fetchUrl: props.badgesUrl,
  realtimeTopic: props.realtimeTopic,
  routeParams: () => props.routeParams,
  watchSource: () => JSON.stringify(watchState.value),
});
const { locale } = useI18n();
const countFormat = computed(() => readableNumberFormat(locale.value));

const COUNT_BADGE_CLASS =
  "rounded-sm bg-elevated px-1.25 py-px font-label text-2xs font-semibold tabular-nums text-dimmed ring-0 in-data-[state=active]:bg-primary/10 in-data-[state=active]:text-primary";

type TabBadge = TabProps["items"][number]["badge"];

function writtenBadge(
  badge: TabBadge,
): string | number | BadgeProps | undefined {
  if (badge === undefined || isNumber(badge)) return badge;
  if (isString(badge) || "key" in badge) return processText(badge);
  const { label } = badge;
  return isString(label) ? { ...badge, label: processText(label) } : badge;
}

function badgeOf(item: TabProps["items"][number]) {
  const fetched = fetchedBadges.value
    ? ownValue(fetchedBadges.value, item.slot)
    : undefined;
  if (fetched === undefined) return writtenBadge(item.badge);
  return isNumber(fetched) ? countFormat.value.format(fetched) : fetched;
}

const tabCount = computed(() => props.items.length);

const PANEL_CLASSES: Record<AxeOrientation, string> = {
  [AxeOrientation.horizontal]: "pt-4",
  [AxeOrientation.vertical]: "pl-5 max-sm:pt-4 max-sm:pl-0",
};

const LIST_CLASSES: Record<AxeOrientation, string> = {
  [AxeOrientation.horizontal]: "",
  [AxeOrientation.vertical]: "w-48 shrink-0 max-sm:w-full",
};

const ROOT_CLASSES: Record<AxeOrientation, string> = {
  [AxeOrientation.horizontal]: "",
  [AxeOrientation.vertical]: "max-sm:flex-col max-sm:items-stretch",
};

const FIT_CLASSES: Record<TabVariant, { list: string; trigger: string }> = {
  [TabVariant.pill]: { list: "w-fit max-w-full", trigger: "grow-0" },
  [TabVariant.link]: { list: "", trigger: "" },
};

const panelClass = computed(() => PANEL_CLASSES[props.orientation]);
const fitClasses = computed(() =>
  props.fit && props.orientation === AxeOrientation.horizontal
    ? FIT_CLASSES[props.variant]
    : undefined,
);
const tabsUi = computed(() => ({
  root: ROOT_CLASSES[props.orientation],
  list: [LIST_CLASSES[props.orientation], fitClasses.value?.list],
  trigger: fitClasses.value?.trigger,

  content: "min-w-0",
  trailingBadge: props.badgesUrl ? COUNT_BADGE_CLASS : undefined,
}));

const {
  activeTab,
  nextTab,
  previousTab,
  goToTab,
  goToFirstTab,
  goToLastTab,
  resetTabs,
} = useTab(tabCount, props);

useTabShortcuts({
  items: props.items,
  goToTab: (index) => {
    if (!props.items[index]?.disabled) void selectTab(index);
  },
});

const root = useTemplateRef<HTMLElement>("root");

const tabList = computed(() =>
  props.orientation === AxeOrientation.horizontal
    ? root.value?.querySelector<HTMLElement>('[role="tablist"]')
    : undefined,
);
const { reveal } = useDragScroll(tabList);

function revealActiveTab(instant: boolean): void {
  const tab = tabList.value?.querySelector<HTMLElement>(
    '[role="tab"][aria-selected="true"]',
  );
  if (tab) reveal(tab, { instant });
}

watch(activeTab, () => revealActiveTab(false), { flush: "post" });
onMounted(() => revealActiveTab(true));

async function selectTab(value: string | number): Promise<void> {
  const next = String(value);
  if (next === activeTab.value) return;
  if (props.unmountOnHide) {
    const panel = root.value?.querySelector('[role="tabpanel"]');
    if (panel && !(await confirmLeave({ within: panel }))) return;
  }
  activeTab.value = next;
}

const tabItems = computed(() => {
  return props.items.map((item, index) => {
    const baseItem = {
      value: String(index),
      slot: item.slot,
      icon: item.icon,
      badge: badgeOf(item),
      disabled: item.disabled,
      avatar: item.avatar,
    };

    return {
      label: processI18n(item.label || "Tab " + (index + 1)),
      ...baseItem,
    };
  });
});

defineExpose({
  nextTab,
  previousTab,
  goToTab,
  goToFirstTab,
  goToLastTab,
  resetTabs,
  activeTab,
});
</script>

<template>
  <div ref="root" class="dms-tab h-full w-full">
    <UTabs
      :model-value="activeTab"
      :items="tabItems"
      :color="props.color"
      :size="props.size"
      :variant="props.variant"
      :orientation="props.orientation"
      :unmount-on-hide="props.unmountOnHide"
      :ui="tabsUi"
      @update:model-value="selectTab"
    >
      <template v-for="item in props.items" :key="item.slot" #[item.slot]>
        <div class="space-y-6" :class="panelClass">
          <slot :name="item.slot" />
        </div>
      </template>
    </UTabs>
  </div>
</template>
