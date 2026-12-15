<script setup lang="ts">
import { useStudioReturn } from "../../composables/layout/studioReturn";

/**
 * The header every page of the Studio draws: the Studio's wordmark, then the
 * `crumb` slot, the `center` slot in the middle, and on the right the
 * `actions` slot followed by "Back to app", which leads to the page the user
 * entered the Studio from, else the app's home. The wordmark is capitalised
 * by CSS, so a screen reader reads a word.
 */
const { t } = useI18n();
const returnTo = useStudioReturn();
</script>

<template>
  <header
    class="border-default bg-default grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b px-3 py-2"
  >
    <div class="flex min-w-0 items-center gap-2">
      <span
        class="text-primary text-sm font-semibold tracking-widest uppercase"
        data-dms-studio-wordmark
      >
        {{ t("dms.mockup.studio.name") }}
      </span>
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
