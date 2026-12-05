<script setup lang="ts">
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";
import {
  jumpResults,
  type OutlineItem,
} from "../../../../utils/componentsOutline";

/**
 * The Components mode's quick jump, which Cmd or Ctrl and K opens from
 * anywhere in the mode: a field and the cards and compositions whose name
 * holds what is typed, the names that start with it first. The arrows move
 * through them, Enter selects one, which the canvas flies to, Shift and
 * Enter opens Focus on it, and Escape, Tab or a click outside closes it and
 * gives the focus back to where it was.
 */
const props = defineProps<{
  items: readonly (OutlineItem & { kind: string })[];
}>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ select: [id: string]; focus: [id: string] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const uid = useId();
const text = ref("");
const index = ref(0);
const field = useTemplateRef<HTMLInputElement>("field");
const results = computed(() => jumpResults(props.items, text.value));
const optionId = (at: number) => `${uid}-option-${at}`;
let returnTo: HTMLElement | undefined;

watch(open, async (isOpen) => {
  if (!isOpen) return;
  returnTo =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : undefined;
  text.value = "";
  index.value = 0;
  await nextTick();
  field.value?.focus();
});
watch(text, () => {
  index.value = 0;
});

function close(): void {
  open.value = false;
  const back = returnTo;
  returnTo = undefined;
  if (back?.isConnected) back.focus({ preventScroll: true });
}

function choose(id: string | undefined, isFocus = false): void {
  if (id === undefined) return;
  returnTo = undefined;
  open.value = false;
  if (isFocus) emit("focus", id);
  else emit("select", id);
}

function onKey(event: KeyboardEvent): void {
  if (event.isComposing) return;
  if (event.key === "ArrowDown") {
    index.value = Math.min(results.value.length - 1, index.value + 1);
  } else if (event.key === "ArrowUp") {
    index.value = Math.max(0, index.value - 1);
  } else if (event.key === "Enter") {
    choose(results.value[index.value]?.id, event.shiftKey);
  } else if (event.key === "Escape" || event.key === "Tab") {
    close();
  } else return;
  event.preventDefault();
  event.stopPropagation();
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-start justify-center bg-black/20 pt-24"
    data-dms-chrome
    @click.self="close()"
  >
    <div
      class="bg-default ring-default w-[32rem] overflow-hidden rounded-xl shadow-xl ring-1"
      role="dialog"
      aria-modal="true"
      :aria-label="t(`${K}.jump_title`)"
      data-dms-quick-jump
    >
      <input
        ref="field"
        v-model="text"
        class="border-default text-highlighted w-full border-b bg-transparent px-4 py-3 text-sm outline-none"
        :placeholder="t(`${K}.jump_placeholder`)"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="results.length > 0"
        :aria-controls="`${uid}-list`"
        :aria-activedescendant="results.length ? optionId(index) : undefined"
        data-dms-quick-jump-input
        @keydown="onKey"
      />
      <ul
        :id="`${uid}-list`"
        class="max-h-80 overflow-y-auto py-1"
        role="listbox"
      >
        <li
          v-for="(item, at) in results"
          :id="optionId(at)"
          :key="item.id"
          class="flex cursor-pointer items-center gap-2 px-4 py-1.5 text-xs"
          :class="at === index ? 'bg-primary/10 text-primary' : 'text-toned'"
          role="option"
          :aria-selected="at === index"
          :data-dms-quick-jump-item="item.id"
          @mouseenter="index = at"
          @click="choose(item.id)"
        >
          <span class="truncate font-mono">{{ item.label }}</span>
          <span class="text-dimmed ms-auto shrink-0">
            {{ t(`${K}.jump_kind_${item.kind}`) }}
          </span>
        </li>
        <li v-if="!results.length" class="text-muted px-4 py-2 text-xs">
          {{ t(`${K}.jump_none`) }}
        </li>
      </ul>
    </div>
  </div>
</template>
