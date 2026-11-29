<script setup lang="ts">
interface Props {
  /** Draw the glow only, without the theme toggle and the logo. */
  hideBrand?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  hideBrand: false,
});

const emit = defineEmits<{
  /** The theme toggle was clicked. */
  toggleColorMode: [];
}>();

const { t } = useI18n();
</script>

<template>
  <!-- Laid out in the stage of EmptyLayout: the glow and the toggle sit on
       it, the logo is its first row. -->
  <div class="contents">
    <!-- v2 .au-stage: in dark only, a cyan glow centred behind the card. -->
    <div
      aria-hidden="true"
      class="pointer-events-none absolute top-[150px] left-1/2 -z-10 h-[560px] w-[720px] max-w-full -translate-x-1/2 bg-(image:--dms-stage-glow)"
    />

    <template v-if="!props.hideBrand">
      <UButton
        variant="ghost"
        color="neutral"
        square
        class="text-muted hover:text-highlighted absolute top-3.5 right-4 z-10"
        :title="t('empty_layout.theme_toggle')"
        :aria-label="t('empty_layout.theme_toggle')"
        @click="emit('toggleColorMode')"
      >
        <UIcon
          name="i-ph-sun-light"
          class="hidden size-[18px] dark:inline-block"
        />
        <UIcon name="i-ph-moon-light" class="size-[18px] dark:hidden" />
      </UButton>

      <header class="mt-9 mb-3.5 flex w-full justify-center">
        <DmsAppLogo class="h-14 w-auto" />
      </header>
    </template>
  </div>
</template>
