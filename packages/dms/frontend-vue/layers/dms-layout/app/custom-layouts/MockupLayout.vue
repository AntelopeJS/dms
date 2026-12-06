<script setup lang="ts">
import { useSidePanelRoom } from "#dms-ui/app/entries/composables/layout/sidePanelState";

defineOptions({
  inheritAttrs: false,
});

/** Where the panel starts until the viewer's top bar, which binds the room's header ref, is measured. */
const TOP_BAR_HEIGHT = "3rem";

const { vars } = useSidePanelRoom({ fallbackTop: TOP_BAR_HEIGHT });
</script>

<template>
  <UDashboardGroup
    data-dms-docks-side-panel
    :persistent="false"
    unit="px"
    :style="vars"
  >
    <main class="bg-default min-w-0 flex-1" data-dms-page-content>
      <slot />
    </main>
  </UDashboardGroup>
</template>
