<script setup lang="ts">
import { useStudioReturn } from "../../composables/layout/studioReturn";

/**
 * The header every page of the Studio draws: the AntelopeJS icon and name
 * with the Studio's badge, then the `crumb` slot, the `center` slot in the middle, and on the right the
 * `actions` slot followed by "Back to app", which leads to the page the user
 * entered the Studio from, else the app's home. The badge is
 * capitalised by CSS, so a screen reader reads a word.
 */
const { t } = useI18n();
const returnTo = useStudioReturn();
const ICON = "/images/antelope-logo/icon.svg";
</script>

<template>
  <header
    class="border-default bg-default border-b-thin grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-2"
  >
    <div class="flex min-w-0 items-center gap-2">
      <div class="flex shrink-0 items-center gap-2" data-dms-studio-brand>
        <img :src="ICON" alt="" class="size-5" data-dms-studio-icon />
        <span class="text-highlighted text-sm font-bold">AntelopeJS</span>
        <UBadge
          color="primary"
          variant="subtle"
          size="sm"
          class="tracking-widest uppercase"
          data-dms-studio-wordmark
        >
          {{ t("dms.mockup.studio.name") }}
        </UBadge>
      </div>
      <slot name="crumb" />
    </div>
    <div>
      <slot name="center" />
    </div>
    <div class="flex items-center justify-end gap-2 whitespace-nowrap">
      <slot name="actions" />
      <UTooltip :text="t('dms.mockup.studio.back_to_app_hint')">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-arrow-left"
          :to="returnTo"
          data-dms-studio-back-to-app
        >
          {{ t("dms.mockup.studio.back_to_app") }}
        </UButton>
      </UTooltip>
    </div>
  </header>
</template>
