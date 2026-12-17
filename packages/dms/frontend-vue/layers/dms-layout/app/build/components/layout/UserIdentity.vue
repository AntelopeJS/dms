<script setup lang="ts">
import type { AvatarProps } from "@nuxt/ui";

interface UserIdentityProps {
  name?: string;
  email?: string;
  avatarSrc?: string;
  avatarSize?: AvatarProps["size"];
}

const props = withDefaults(defineProps<UserIdentityProps>(), {
  name: undefined,
  email: undefined,
  avatarSrc: undefined,
  avatarSize: "sm",
});
</script>

<template>
  <span class="flex min-w-0 flex-1 items-center gap-2.5">
    <UAvatar
      :src="props.avatarSrc"
      :alt="props.name"
      :size="props.avatarSize"
      class="shrink-0"
    />
    <span class="flex min-w-0 flex-1 flex-col">
      <span
        class="text-highlighted text-md truncate leading-tight font-semibold"
      >
        {{ props.name }}
      </span>
      <span class="text-muted text-2xs font-label truncate font-medium">
        {{ props.email }}
      </span>
    </span>
  </span>
</template>
