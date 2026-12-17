<script setup lang="ts">
/**
 * The menu item of the dashboard in its two places: a short vertical list, as
 * the page's own menu draws it, and a short horizontal bar, as the top menu
 * does, one item active in each. The list reads the `--dms-nav-active-*`
 * variables and the bar the `--dms-nav-bar-active-*` ones, both set by the
 * style of the active item.
 */
const props = defineProps<{ variant: string }>();
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);
const ITEMS = [
  { id: "orders", icon: "i-ph-receipt", isActive: true },
  { id: "customers", icon: "i-ph-users", isActive: false },
  { id: "reports", icon: "i-ph-chart-bar", isActive: false },
] as const;
</script>

<template>
  <nav
    v-if="props.variant === 'bar'"
    class="border-default border-b-thin flex w-full max-w-72 items-stretch gap-1"
    :aria-label="s('nav')"
    data-dms-nav-sample="bar"
  >
    <span
      v-for="item in ITEMS"
      :key="item.id"
      class="border-b-thick flex items-center gap-2 px-3 py-2 text-sm"
      :class="
        item.isActive
          ? 'border-(--dms-nav-bar-active-underline) bg-(--dms-nav-bar-active-bg) text-(--dms-nav-bar-active-text) ring-1 ring-(--dms-nav-bar-active-border) ring-inset'
          : 'text-muted border-transparent'
      "
      :aria-current="item.isActive ? 'page' : undefined"
    >
      <UIcon
        :name="item.icon"
        class="size-4 shrink-0"
        :class="item.isActive ? 'text-(--dms-nav-bar-active-icon)' : ''"
      />
      <span class="truncate">{{ s(`menu_${item.id}`) }}</span>
    </span>
  </nav>
  <nav
    v-else
    class="flex w-full max-w-60 flex-col gap-0.5"
    :aria-label="s('nav')"
    data-dms-nav-sample="list"
  >
    <span
      v-for="item in ITEMS"
      :key="item.id"
      class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm"
      :class="
        item.isActive
          ? 'bg-(--dms-nav-active-bg) text-(--dms-nav-active-text) ring-1 ring-(--dms-nav-active-border) ring-inset'
          : 'text-muted'
      "
      :aria-current="item.isActive ? 'page' : undefined"
    >
      <UIcon :name="item.icon" class="size-4 shrink-0" />
      <span class="truncate">{{ s(`menu_${item.id}`) }}</span>
    </span>
  </nav>
</template>
