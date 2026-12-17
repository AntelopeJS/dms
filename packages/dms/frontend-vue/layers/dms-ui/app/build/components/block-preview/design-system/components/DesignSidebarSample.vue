<script setup lang="ts">
/**
 * The sidebar of the dashboard, small: a panel with a heading and three menu
 * rows, one active, in the colours of `dms.sidebar.*`. A window around it
 * shows the layout: the gap the inset leaves, the corners the radius rounds
 * and the frame of the panel's start, top and bottom sides. The active row
 * reads the `--dms-nav-active-*` variables the `dms-sidebar` class points at
 * the sidebar's own.
 */
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);
const ROWS = [
  { id: "orders", icon: "i-ph-receipt", isActive: true },
  { id: "customers", icon: "i-ph-users", isActive: false },
  { id: "reports", icon: "i-ph-chart-bar", isActive: false },
] as const;
</script>

<template>
  <div
    class="bg-elevated w-full max-w-60 p-(--dms-sidebar-inset)"
    data-dms-sidebar-sample
  >
    <nav
      class="dms-sidebar border-e-thin flex flex-col gap-0.5 rounded-(--dms-sidebar-radius) border-y-(length:--dms-sidebar-frame) border-s-(length:--dms-sidebar-frame) border-(--dms-sidebar-border) p-2"
      :aria-label="s('sidebar')"
    >
      <span class="text-highlighted px-2 py-1 text-sm font-semibold">
        {{ s("sidebar_project") }}
      </span>
      <span class="text-muted px-2 pt-1 text-xs font-medium">
        {{ s("sidebar_group") }}
      </span>
      <span
        v-for="row in ROWS"
        :key="row.id"
        class="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm"
        :class="
          row.isActive
            ? 'bg-(--dms-nav-active-bg) text-(--dms-nav-active-text) ring-1 ring-(--dms-nav-active-border) ring-inset'
            : 'text-default hover:bg-elevated'
        "
        :aria-current="row.isActive ? 'page' : undefined"
        data-dms-sidebar-sample-row
      >
        <UIcon :name="row.icon" class="size-4 shrink-0" />
        <span class="truncate">{{ s(`menu_${row.id}`) }}</span>
      </span>
    </nav>
  </div>
</template>
