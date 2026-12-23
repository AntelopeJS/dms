<script setup lang="ts">
import { unrefElement } from "@vueuse/core";
import { nextTick, ref, useTemplateRef } from "vue";
import Button, { type ButtonProps } from "@nuxt/ui/components/Button.vue";
import DropdownMenu, {
  type DropdownMenuProps,
  type DropdownMenuSlots,
} from "@nuxt/ui/components/DropdownMenu.vue";

/**
 * A menu a table draws once per row or per column. Few are ever opened, so it
 * draws its button alone, as a closed menu draws it, until the first click or
 * key: it then mounts the menu and hands the focus and that event to the menu's
 * own button, which opens it as it opens any other time.
 */
const props = defineProps<{
  button: ButtonProps & { id: string; "aria-label"?: string };
  menu: DropdownMenuProps;
}>();
const slots = defineSlots<DropdownMenuSlots>();

const isMounted = ref(false);
const trigger = useTemplateRef("trigger");

async function mountAndReplay(event: MouseEvent | KeyboardEvent) {
  isMounted.value = true;
  await nextTick();
  const button = unrefElement(trigger);
  button?.focus();
  button?.dispatchEvent(
    event instanceof KeyboardEvent
      ? new KeyboardEvent(event.type, event)
      : new MouseEvent(event.type, event),
  );
}
</script>

<template>
  <DropdownMenu v-if="isMounted" v-bind="props.menu">
    <Button ref="trigger" v-bind="props.button" />
    <template v-for="(_, name) in slots" #[name]="slotProps" :key="name">
      <slot :name="name" v-bind="slotProps" />
    </template>
  </DropdownMenu>
  <Button
    v-else
    v-bind="props.button"
    aria-haspopup="menu"
    aria-expanded="false"
    data-state="closed"
    @click="mountAndReplay"
    @keydown.enter.space.down.prevent="mountAndReplay"
  />
</template>
