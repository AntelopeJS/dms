<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import MockupPlaceLink from "./MockupPlaceLink.vue";

/**
 * The mockup's title in the top bar, with a menu whose Rename turns it into an
 * input: Enter and a click away save, Escape puts the title back, and an empty
 * title is refused. The folder name is never renamed here. While a place under
 * the diagram is on screen, `diagram` makes the title the link that leads back
 * to it, with `leave`, and the menu keeps a button of its own beside it.
 */
const props = defineProps<{
  title: string;
  diagram?: { to: string; tip: string; shortcut?: MockupShortcutId };
}>();
const emit = defineEmits<{ rename: [title: string]; leave: [] }>();

const MAX_TITLE_LENGTH = 120;

const { t } = useI18n();
const isEditing = ref(false);
const isRefused = ref(false);
const draft = ref("");
const field = useTemplateRef<HTMLElement>("field");
let isSettled = true;

async function start(): Promise<void> {
  draft.value = props.title;
  isRefused.value = false;
  isSettled = false;
  isEditing.value = true;
  await nextTick();
  const input = field.value?.querySelector("input");
  input?.focus();
  input?.select();
}

function save(): void {
  if (isSettled) return;
  const next = draft.value.trim();
  isRefused.value = next === "";
  if (isRefused.value) return;
  isSettled = true;
  isEditing.value = false;
  if (next !== props.title) emit("rename", next);
}

function cancel(): void {
  if (isSettled) return;
  isSettled = true;
  isEditing.value = false;
}

const items = computed<DropdownMenuItem[]>(() => [
  {
    label: t("dms.mockup.title_rename"),
    icon: "i-ph-pencil-simple",
    "data-dms-mockup-title-edit": "",
    onSelect: () => void start(),
  },
]);

/** Keeps the focus where Rename put it, which the menu would otherwise hand back to its trigger as it closes. */
const menuContent = {
  onCloseAutoFocus: (event: Event) => event.preventDefault(),
};

function onBlur(): void {
  if (draft.value.trim() === "") cancel();
  else save();
}
</script>

<template>
  <h1
    class="text-highlighted flex max-w-72 min-w-14 shrink items-center text-sm font-semibold"
    :aria-current="diagram ? undefined : 'page'"
    data-dms-mockup-title
  >
    <span v-if="isEditing" ref="field" class="block">
      <UInput
        v-model="draft"
        size="sm"
        :maxlength="MAX_TITLE_LENGTH"
        :color="isRefused ? 'error' : 'neutral'"
        :aria-label="t('dms.mockup.rename_title')"
        :aria-invalid="isRefused"
        data-dms-mockup-title-input
        @keydown.enter.prevent="save"
        @keydown.esc.prevent="cancel"
        @blur="onBlur"
      />
    </span>
    <template v-else>
      <MockupPlaceLink
        v-if="diagram"
        place="diagram"
        :label="title"
        v-bind="diagram"
        @follow="emit('leave')"
      />
      <UDropdownMenu :items="items" :content="menuContent">
        <UButton
          color="neutral"
          variant="ghost"
          class="text-highlighted data-[state=open]:bg-elevated gap-1.5 rounded-md px-1 py-0.5 text-sm font-semibold"
          :class="diagram ? 'shrink-0' : 'min-w-0'"
          :aria-label="diagram && t('dms.mockup.title_menu')"
          data-dms-mockup-title-menu
        >
          <span v-if="!diagram" class="truncate">{{ title }}</span>
          <UIcon name="i-ph-caret-down" class="text-muted size-3.5 shrink-0" />
        </UButton>
      </UDropdownMenu>
    </template>
  </h1>
</template>
