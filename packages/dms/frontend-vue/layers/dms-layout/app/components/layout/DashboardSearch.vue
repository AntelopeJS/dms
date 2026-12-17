<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  useTemplateRef,
} from "vue";
import CommandPaletteAssistantAnswer from "../../build/components/layout/CommandPaletteAssistantAnswer.vue";
import { ASSISTANT_MODE_KEY } from "../../build/composables/command-palette/assistantGroups";
import { useCommandPaletteAssistantMode } from "../../build/composables/command-palette/useCommandPaletteAssistantMode";
import { SHORTCUTS_PAGE_SHORTCUT } from "#dms-ui/app/entries/composables/global/shortcuts";
import { COMMAND_PALETTE_FUSE_OPTIONS } from "#dms-ui/app/utils/commandPaletteSearchText";

const { t } = useI18n();
const forcedColorMode = useForcedColorMode();
const appConfig = useDmsAppConfig();
const { groups: sourceGroups } = useCommandPaletteGroups();
const fuse = COMMAND_PALETTE_FUSE_OPTIONS;
const {
  isOpen,
  searchTerm,
  assistant,
  isAssistantMode,
  answer,
  groups,
  announcement,
  setMode,
  onInputKeydown,
} = useCommandPaletteAssistantMode(sourceGroups);

const footerRef = useTemplateRef<HTMLElement>("footer");
const input = { onKeydown: onInputKeydown };

const MODAL_TRANSITION_CLASS = "transition-shadow duration-300";

const ASSISTANT_EMPTY_CLASS = "p-0 text-start";
const SEARCH_UI = { modal: MODAL_TRANSITION_CLASS };
const ASSISTANT_UI = {
  modal: `${MODAL_TRANSITION_CLASS} shadow-[var(--dms-shadow-cmdk),var(--dms-assistant-halo)]`,
  input: "[&_input]:caret-secondary [&_[data-slot=leadingIcon]]:text-secondary",
  empty: ASSISTANT_EMPTY_CLASS,
};

const paletteUi = computed(() =>
  isAssistantMode.value ? ASSISTANT_UI : SEARCH_UI,
);

/** Brings focus back to the prompt after the control that held it goes away. */
async function focusInput(): Promise<void> {
  await nextTick();
  footerRef.value
    ?.closest('[role="dialog"]')
    ?.querySelector<HTMLInputElement>("input")
    ?.focus();
}

function switchMode(): void {
  setMode(isAssistantMode.value ? "search" : "assistant");
  void focusInput();
}

function close(): void {
  isOpen.value = false;
}

/** The page "?" opens: the keyboard shortcuts, in the user's settings. */
const SHORTCUTS_PAGE_PATH = "/settings/user/shortcuts";

defineShortcuts({
  [SHORTCUTS_PAGE_SHORTCUT]: () => {
    void navigateDms(SHORTCUTS_PAGE_PATH);
  },
});

/**
 * Set on `<html>` while the palette is mounted, which is while its ⌘ K /
 * Ctrl K shortcut listens. The palette renders nothing until opened and
 * loads after the dashboard around it, so nothing else on the page shows
 * when the shortcut starts to work: a browser test waits for this attribute
 * before it presses the keys.
 */
const MOUNTED_ATTRIBUTE = "data-dms-command-palette";

onMounted(() => {
  document.documentElement.setAttribute(MOUNTED_ATTRIBUTE, "");
});

onBeforeUnmount(() => {
  document.documentElement.removeAttribute(MOUNTED_ATTRIBUTE);
});
</script>

<template>
  <!-- Nuxt UI ships no `dashboardSearch.title` / `.description` message, so
       leaving these props out exposes those raw keys as the dialog's
       accessible name. -->
  <UDashboardSearch
    v-model:open="isOpen"
    v-model:search-term="searchTerm"
    :groups="groups"
    :fuse="fuse"
    :color-mode="!isAssistantMode && forcedColorMode === undefined"
    :input="input"
    :icon="isAssistantMode ? assistant?.icon : undefined"
    :placeholder="isAssistantMode ? assistant?.placeholder : undefined"
    :ui="paletteUi"
    :title="t('commandPalette.dialog.title')"
    :description="t('commandPalette.dialog.description')"
  >
    <template v-if="assistant && isAssistantMode" #empty>
      <CommandPaletteAssistantAnswer
        v-if="answer"
        :key="answer.id"
        :label="assistant.label"
        :icon="assistant.icon"
        :component="assistant.answerComponent"
        :prompt="answer.prompt"
        :close="close"
      />
      <p v-else class="text-muted px-6 py-8 text-center text-sm">
        {{ t("commandPalette.assistant.emptyPrompt") }}
      </p>
    </template>

    <!-- v2 footer band: the keys that drive the palette. -->
    <template #footer>
      <span ref="footer" class="sr-only" aria-live="polite">
        {{ announcement }}
      </span>
      <span v-if="isAssistantMode" class="inline-flex items-center gap-1.5">
        <UKbd value="↵" size="sm" />
        {{ t("commandPalette.footer.send") }}
      </span>
      <template v-else>
        <span class="inline-flex items-center gap-1.5">
          <UKbd value="↑" size="sm" />
          <UKbd value="↓" size="sm" />
          {{ t("commandPalette.footer.navigate") }}
        </span>
        <span class="inline-flex items-center gap-1.5">
          <UKbd value="↵" size="sm" />
          {{ t("commandPalette.footer.open") }}
        </span>
      </template>
      <span class="inline-flex items-center gap-1.5">
        <UKbd value="Esc" size="sm" />
        {{ t("commandPalette.footer.close") }}
      </span>
      <UButton
        v-if="assistant"
        class="text-muted ms-auto gap-1.5 px-2 py-0.5 text-xs hover:bg-(--dms-assistant-tint) hover:text-(--ui-assistant)"
        color="neutral"
        variant="ghost"
        size="xs"
        :icon="isAssistantMode ? appConfig.ui.icons.search : assistant.icon"
        :ui="{
          leadingIcon: isAssistantMode ? undefined : 'text-(--ui-assistant)',
        }"
        data-slot="assistantToggle"
        @mousedown.prevent
        @click="switchMode"
      >
        {{
          isAssistantMode
            ? t("commandPalette.footer.backToSearch")
            : t("commandPalette.footer.askAi")
        }}
        <UKbd :value="ASSISTANT_MODE_KEY" size="sm" />
      </UButton>
    </template>
  </UDashboardSearch>
</template>
