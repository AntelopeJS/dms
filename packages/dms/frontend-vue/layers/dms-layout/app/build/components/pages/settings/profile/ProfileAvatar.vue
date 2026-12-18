<script setup lang="ts">
interface ProfileAvatarProps {
  name: string;
  src?: string | null;
  loading?: boolean;
}

const props = withDefaults(defineProps<ProfileAvatarProps>(), {
  src: null,
  loading: false,
});

const emit = defineEmits<{
  edit: [];
}>();

const { t } = useI18n();
</script>

<template>
  <!-- v2 .cs-avatar__img: 64px gradient initials ringed by the card, with a
       camera badge that opens the picker. -->
  <div class="relative size-16 shrink-0">
    <UAvatar
      :src="props.src ?? undefined"
      :alt="props.name"
      class="size-16 text-xl ring-3 ring-(--ui-bg) outline outline-offset-3 outline-(--ui-border-accented)"
    />
    <span
      v-if="props.loading"
      class="absolute inset-0 grid place-items-center rounded-full bg-(--ui-bg)/60"
    >
      <UIcon
        name="i-ph-circle-notch"
        class="text-highlighted size-5 animate-spin"
      />
    </span>
    <UButton
      type="button"
      color="neutral"
      variant="ghost"
      icon="i-ph-camera"
      class="bg-elevated border-accented text-toned hover:bg-elevated hover:text-highlighted border-thin rounded-pill absolute -end-1 -bottom-1 grid size-6 place-items-center p-0 font-normal shadow-(--dms-control-shadow)"
      :ui="{ leadingIcon: 'size-3.25' }"
      :aria-label="t('page.settings.profile.avatar_upload')"
      @click="emit('edit')"
    />
  </div>
</template>
