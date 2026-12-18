<script setup lang="ts">
interface Props {
  /** Draw the glow only, without the theme toggle and the logo. */
  hideBrand?: boolean;
  /** Why the theme toggle cannot be used: it is drawn disabled and says so as its title. */
  toggleDisabledReason?: string;
}

const props = withDefaults(defineProps<Props>(), {
  hideBrand: false,
  toggleDisabledReason: undefined,
});

const emit = defineEmits<{
  /** The theme toggle was clicked. */
  toggleColorMode: [];
}>();

const { t } = useI18n();
</script>

<template>
  <div class="contents">
    <!-- v2 .au-stage: in dark only, a cyan glow centred behind the card. -->
    <div
      aria-hidden="true"
      class="pointer-events-none absolute top-37.5 left-1/2 -z-10 h-140 w-180 max-w-full -translate-x-1/2 bg-(image:--dms-stage-glow-image)"
    />

    <template v-if="!props.hideBrand">
      <UButton
        variant="ghost"
        color="neutral"
        square
        class="text-muted hover:text-highlighted absolute top-3.5 right-4 z-10"
        :disabled="props.toggleDisabledReason !== undefined"
        :title="props.toggleDisabledReason ?? t('empty_layout.theme_toggle')"
        :aria-label="t('empty_layout.theme_toggle')"
        @click="emit('toggleColorMode')"
      >
        <UIcon
          name="i-ph-sun-light"
          class="hidden size-4.5 dark:inline-block"
        />
        <UIcon name="i-ph-moon-light" class="size-4.5 dark:hidden" />
      </UButton>

      <header class="mt-9 mb-3.5 flex w-full justify-center">
        <DmsAppLogo class="h-7.5 w-auto" />
      </header>
    </template>
  </div>
</template>
