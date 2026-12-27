<script setup lang="ts" generic="T extends Data">
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";
import { injectLocal } from "@vueuse/core";
import ULink from "@nuxt/ui/components/Link.vue";
import { tv } from "../../utils/tv";
import type { ShallowRef } from "vue";
import type { Data, TableSharedData, NavItem } from "./TableRoot.vue";
import { useTableConfigClipboard } from "../../composables/table/useTableConfigClipboard";

export interface MenuRootEmits {
  (e: "navigate", view: string): void;
}

const theme = tv({
  slots: {
    list: "p-1.5",
    item: "text-default hover:bg-accented/30 relative flex w-full cursor-default select-none items-center gap-1.5 rounded-sm py-1 pl-2 pr-1 text-start text-sm outline-none focus-visible:bg-accented/30 group",

    leadingIcon:
      "size-4 text-dimmed group-hover:text-default transition-colors",
    itemLabel: "truncate",

    trailing: "ms-auto inline-flex items-center gap-1.5",
    trailingIcon: "size-4",

    kbds: "hidden shrink-0 items-center gap-1 lg:inline-flex",
  },
});

const emits = defineEmits<MenuRootEmits>();
const { t } = useI18n();

const appConfig = useDmsAppConfig();

const tableSharedData =
  injectLocal<ShallowRef<TableSharedData<T>>>("tableSharedData");

const { exportConfig } = useTableConfigClipboard();

const navItems = computed((): NavItem[] => {
  const capabilities = tableSharedData?.value?.activeCapabilities.value;
  const base: NavItem[] = [
    ...(capabilities?.columnManagement
      ? [
          {
            label: t("dms.table.columns_title"),
            icon: "i-ph-columns",
            hasSubMenu: true,
            showIndicator: !!tableSharedData?.value?.hasCustomColumns.value,
            onSelect: () => emits("navigate", "columns"),
          },
        ]
      : []),
    {
      label: t("dms.table.page_size_title"),
      icon: "i-ph-list",
      hasSubMenu: true,
      onSelect: () => emits("navigate", "page"),
    },

    ...(capabilities?.columnManagement
      ? [
          {
            label: t("dms.table.density_title"),
            icon: "i-ph-arrows-in-line-vertical",
            hasSubMenu: true,
            onSelect: () => emits("navigate", "density"),
          },
        ]
      : []),
    ...(tableSharedData?.value?.hasDisplaySwitcher
      ? [
          {
            label: t("dms.table.view_mode_title"),
            icon: "i-ph-kanban",
            hasSubMenu: true,
            onSelect: () => emits("navigate", "viewMode"),
          },
        ]
      : []),
    {
      label: t("dms.table.export_config"),
      icon: "i-ph-clipboard-text",
      hasSubMenu: false,
      onSelect: () => exportConfig(),
    },
    {
      label: t("dms.table.import_config"),
      icon: "i-ph-clipboard",
      hasSubMenu: true,
      onSelect: () => emits("navigate", "import"),
    },
  ];

  if (
    tableSharedData?.value?.customNavItems &&
    tableSharedData.value.customNavItems.length > 0
  ) {
    base.push(...tableSharedData.value.customNavItems);
  }

  return base;
});

const uiTableMenuRootVariant = atomTheme("tableMenuRoot", theme);
const uiTableMenuRoot = computed(() => uiTableMenuRootVariant());
</script>

<template>
  <ul
    :class="uiTableMenuRoot.list()"
    v-bind="atomMarker({ tableMenuRoot: 'default' })"
  >
    <li v-for="(item, index) in navItems" :key="index">
      <ULink
        raw
        :class="uiTableMenuRoot.item()"
        @click="item.onSelect?.($event)"
      >
        <UChip :show="!!item.showIndicator" size="2xs">
          <Icon
            v-if="item.icon"
            :name="item.icon"
            :class="uiTableMenuRoot.leadingIcon()"
          />
        </UChip>
        <div :class="uiTableMenuRoot.itemLabel()">
          {{ item.label }}
        </div>

        <span :class="uiTableMenuRoot.trailing()">
          <Icon
            v-if="item.hasSubMenu"
            :name="appConfig.ui.icons.chevronRight"
            :class="uiTableMenuRoot.trailingIcon()"
          />
          <span v-else-if="item.kbds?.length" :class="uiTableMenuRoot.kbds()">
            <UKbd
              v-for="(kbd, kbdIndex) in item.kbds"
              :key="kbdIndex"
              size="sm"
              v-bind="typeof kbd === 'string' ? { value: kbd } : kbd"
            />
          </span>
        </span>
      </ULink>
    </li>
  </ul>
</template>
