<script setup lang="ts">
import StudioHeader from "#dms-ui/app/entries/components/studio/StudioHeader";
import {
  SIDE_PANEL_ROOM_CLASS,
  useSidePanelRoom,
} from "#dms-ui/app/entries/composables/layout/sidePanelState";
import { useStudioAtoms } from "#dms-ui/app/entries/composables/layout/studioAtoms";
import { STUDIO_PATH } from "#dms-ui/app/entries/utils/mockupLinks";

defineOptions({
  inheritAttrs: false,
});

/**
 * The layout of every page of the Studio, which draws no DMS sidebar and no
 * DMS header, and marks `<html>` with `data-dms-studio` so the Studio's fixed
 * theme applies, and itself with `data-dms-chrome` so the platform design
 * system's atom settings stay off its pages, its atoms' variants and colors
 * included (`useStudioAtoms`). The mockup's viewer draws its own header. The list and the
 * New mockup page set `place`, which makes the layout draw the Studio's header
 * with that page's crumb, bind it as the side panel's header, and scroll the
 * page under it, under the page's `description` when it has one.
 */
const props = defineProps<{
  place?: "list" | "new";
  description?: string;
}>();

/** Where the panel starts until the Studio's header, which binds the room's header ref, is measured. */
const TOP_BAR_HEIGHT = "3rem";

const { t } = useI18n();
const { processI18n } = useTranslation();
const { vars, headerRef } = useSidePanelRoom({ fallbackTop: TOP_BAR_HEIGHT });
useHead({ htmlAttrs: { "data-dms-studio": "" } });
useStudioAtoms();
</script>

<template>
  <UDashboardGroup
    data-dms-docks-side-panel
    data-dms-chrome
    :persistent="false"
    unit="px"
    :style="vars"
  >
    <div v-if="props.place" class="flex h-dvh min-w-0 flex-1 flex-col">
      <StudioHeader ref="headerRef" data-dms-studio-header>
        <template #crumb>
          <template v-if="props.place === 'new'">
            <UButton
              size="sm"
              color="neutral"
              variant="ghost"
              icon="i-ph-arrow-left"
              :to="STUDIO_PATH"
              data-dms-studio-crumb-mockups
            >
              {{ t("dms.mockup.studio.mockups") }}
            </UButton>
            <span class="text-dimmed" aria-hidden="true">/</span>
            <span class="text-highlighted text-sm font-medium">
              {{ t("dms.mockup.studio.new_mockup") }}
            </span>
          </template>
          <span
            v-else
            class="text-highlighted text-sm font-medium"
            aria-current="page"
            data-dms-studio-crumb-mockups
          >
            {{ t("dms.mockup.studio.mockups") }}
          </span>
        </template>
      </StudioHeader>
      <main
        class="bg-default min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6"
        :class="SIDE_PANEL_ROOM_CLASS"
        data-dms-page-content
      >
        <p
          v-if="props.description"
          class="text-muted mb-4 text-sm"
          data-dms-studio-description
        >
          {{ processI18n(props.description) }}
        </p>
        <slot />
      </main>
    </div>
    <main v-else class="bg-default min-w-0 flex-1" data-dms-page-content>
      <slot />
    </main>
  </UDashboardGroup>
</template>
