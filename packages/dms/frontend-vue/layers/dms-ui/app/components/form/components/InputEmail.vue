<script setup lang="ts">
import type { InputProps, InputEmits, InputSlots } from "@nuxt/ui";
import { useForwardPropsEmits } from "reka-ui";

const props = defineProps<InputProps>();
const emits = defineEmits<InputEmits>();
const slots = defineSlots<InputSlots>();

const forwarded = useForwardPropsEmits(props, emits);
</script>

<template>
  <UInput v-bind="forwarded" type="email" leading leading-icon="i-ph-envelope">
    <template v-for="(_, name) in slots" #[name]="slotProps" :key="name">
      <slot :name="name" v-bind="slotProps" />
    </template>
  </UInput>
</template>
