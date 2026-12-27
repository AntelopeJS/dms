<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import MockupPlaceLink from "./MockupPlaceLink.vue";

/**
 * The mockup's title in the top bar, with a menu whose Rename turns it into an
 * input: Enter and a click away save, Escape puts the title back, and an empty
 * title is refused. The folder name is never renamed here.
 */
const props = defineProps<{
  title: string;
  /** A past version is on screen: its title is shown and cannot be changed. */
  readOnly?: boolean;
  diagramLink?: { to: string; tip: string; shortcut?: MockupShortcutId };
}>();
const emit = defineEmits<{ rename: [title: string]; leave: [] }>();

const MAX_TITLE_LENGTH = 120;

const { t } = useI18n();
const isEditing = ref(false);
const isRefused = ref(false);
const draft = ref("");
const field = useTemplateRef<HTMLElement>("field");
let isSettled = true;
let opened = "";

async function start(): Promise<void> {
  opened = props.title;
  draft.value = opened;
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
  if (next !== opened) emit("rename", next);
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
    disabled: props.readOnly,
    "data-dms-mockup-title-edit": "",
    onSelect: () => void start(),
  },
]);

/** Keeps the focus where Rename put it, which the menu would otherwise hand back to its trigger as it closes. */
const menuContent = {
  onCloseAutoFocus: (event: Event) => {
    if (isEditing.value) event.preventDefault();
  },
};

function settleOnKey(event: KeyboardEvent, settle: () => void): void {
  if (event.isComposing) return;
  event.preventDefault();
  settle();
}

function onBlur(): void {
  if (draft.value.trim() === "") cancel();
  else save();
}
</script>

<template>
  <h1
    class="text-highlighted flex max-w-72 min-w-14 shrink items-center text-sm font-semibold"
    :aria-current="diagramLink ? undefined : 'page'"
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
        @keydown.enter="settleOnKey($event, save)"
        @keydown.esc="settleOnKey($event, cancel)"
        @blur="onBlur"
      />
    </span>
    <template v-else>
      <MockupPlaceLink
        v-if="diagramLink"
        place="diagram"
        :label="title"
        v-bind="diagramLink"
        @follow="emit('leave')"
      />
      <UDropdownMenu :items="items" :content="menuContent">
        <UButton
          color="neutral"
          variant="ghost"
          class="text-highlighted data-[state=open]:bg-elevated gap-1.5 rounded-md px-1 py-0.5 text-sm font-semibold"
          :class="diagramLink ? 'shrink-0' : 'min-w-0'"
          :aria-label="diagramLink && t('dms.mockup.title_menu')"
          data-dms-mockup-title-menu
        >
          <span v-if="!diagramLink" class="truncate">{{ title }}</span>
          <UIcon name="i-ph-caret-down" class="text-muted size-3.5 shrink-0" />
        </UButton>
      </UDropdownMenu>
    </template>
  </h1>
</template>
