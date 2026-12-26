<script setup lang="ts">
import { publicComponent } from "#dms-ui/app/entries/utils/publicComponent";
import { monoBadge } from "#dms-ui/app/entries/utils/atoms";
import { useShortcutRegistry } from "#dms-ui/app/entries/composables/shortcuts/useShortcutRegistry";
import KeyboardShortcut from "../../build/components/pages/settings/shortcut/KeyboardShortcut.vue";
import { usePageHeaderActions } from "#dms-ui/app/composables/layout/usePageHeaderActions";
import DmsSearchInput from "#dms-ui/app/entries/components/form/SearchInput";
import {
  keyboardKeyLabel,
  type KeyboardPlatform,
  useKeyboardPlatform,
} from "#dms-ui/app/composables/global/keyboardPlatform";

interface ShortcutGroupView {
  key: string;
  title: string;
  description: string;
  shortcuts: ShortcutMetadata[];
}

const I18N_PREFIX = "$";
const KEYBOARD_I18N_PREFIX = "$keyboard.";
const GROUP_I18N = "page.settings.shortcuts.groups";

const { t, te } = useI18n();
const { getRegistry } = useShortcutRegistry();
const shortcuts: Ref<ComponentShortcuts[]> = getRegistry();

const { platform: detectedPlatform } = useKeyboardPlatform();
const platform = ref<KeyboardPlatform>(detectedPlatform.value);
watch(detectedPlatform, (next) => {
  platform.value = next;
});
const query = ref("");

const KEYBOARD_PLATFORMS: readonly KeyboardPlatform[] = ["mac", "other"];

const platformItems = computed(() => [
  {
    value: "mac",
    label: t("page.settings.shortcuts.os_mac"),
    icon: "i-ph-apple-logo",
  },
  {
    value: "other",
    label: t("page.settings.shortcuts.os_other"),
    icon: "i-ph-windows-logo",
  },
]);

usePageHeaderActions(() =>
  h(publicComponent("DmsSegmentedControl"), {
    items: platformItems.value,
    modelValue: platform.value,
    size: "xs",
    ariaLabel: t("page.settings.shortcuts.layout_label"),
    "onUpdate:modelValue": (value: string | number | undefined) => {
      const picked = KEYBOARD_PLATFORMS.find((known) => known === value);
      if (picked) platform.value = picked;
    },
  }),
);

function translate(token: string): string {
  if (token.startsWith(I18N_PREFIX)) return t(token.slice(I18N_PREFIX.length));
  return token.toUpperCase();
}

/**
 * A `$keyboard.*` key takes the platform's label when it has one (⌘, Ctrl,
 * ⇧…, shared with every other hint); any other keeps its translated name.
 */
function keyLabel(token: string): string {
  if (token.startsWith(KEYBOARD_I18N_PREFIX)) {
    const key = token.slice(KEYBOARD_I18N_PREFIX.length);
    const label = keyboardKeyLabel(key, platform.value);
    if (label !== key) return label;
  }
  return translate(token);
}

function groupKey(component: string): string {
  const name = component.replace(/^\$/, "");
  return name.slice(name.lastIndexOf(".") + 1).toLowerCase();
}

function groupText(component: string, field: "title" | "description"): string {
  const key = `${GROUP_I18N}.${groupKey(component)}.${field}`;
  if (te(key)) return t(key);
  return field === "title" ? translate(component) : "";
}

function matchesQuery(shortcut: ShortcutMetadata, needle: string): boolean {
  const haystack = [
    translate(shortcut.descriptionKey),
    shortcut.condition ? translate(shortcut.condition.descriptionKey) : "",
    ...shortcut.key.map(keyLabel),
  ];
  return haystack.some((text) => text.toLocaleLowerCase().includes(needle));
}

const groups = computed<ShortcutGroupView[]>(() => {
  const needle = query.value.trim().toLocaleLowerCase();
  return shortcuts.value
    .map((group) => ({
      key: group.component,
      title: groupText(group.component, "title"),
      description: groupText(group.component, "description"),
      shortcuts: group.shortcuts.filter(
        (shortcut) => !needle || matchesQuery(shortcut, needle),
      ),
    }))
    .filter((group) => group.shortcuts.length > 0);
});

const shortcutCount = computed(() =>
  shortcuts.value.reduce((total, group) => total + group.shortcuts.length, 0),
);

const detectedTexts = computed(() =>
  platformItems.value.map(({ value, label }) => ({
    platform: value,
    text: t("page.settings.shortcuts.detected", {
      os: label,
      count: shortcutCount.value,
      groups: shortcuts.value.length,
    }),
  })),
);

const countBadge = monoBadge(
  "chip",
  "bg-elevated text-dimmed text-2xs font-semibold",
);
</script>

<!-- Rendered on the server too: the list is static, and the platform comes
     from the cookie both sides read, so only the key labels and the detected
     layout's line can change once the browser has detected its own. The line
     keeps the room of the longer text, so the groups stay in place. -->
<template>
  <div>
    <div class="mb-7 flex flex-wrap items-center gap-x-4 gap-y-2">
      <!-- "/" stays with the settings menu search (SettingsNav): this page's
        own search takes ⌘ / or Ctrl /, its hint drawn for the layout picked
        in the header. -->
      <DmsSearchInput
        id="shortcuts-search"
        v-model="query"
        :placeholder="t('page.settings.shortcuts.search_placeholder')"
        shortcut="page"
        :hint-platform="platform"
        class="w-full max-w-105"
      />
      <span class="text-muted inline-flex items-center gap-1.5 text-xs">
        <UIcon name="i-ph-info" class="size-3.5 shrink-0" />
        <span class="inline-grid items-center">
          <span
            v-for="item in detectedTexts"
            :key="item.platform"
            class="col-start-1 row-start-1"
            :class="{ invisible: item.platform !== detectedPlatform }"
          >
            {{ item.text }}
          </span>
        </span>
      </span>
    </div>

    <DmsSectionPanel
      v-for="group in groups"
      :key="group.key"
      :title="group.title"
      :description="group.description"
    >
      <template #badge>
        <span v-bind="countBadge">
          {{ group.shortcuts.length }}
        </span>
      </template>

      <DmsFieldRow
        v-for="(shortcut, index) in group.shortcuts"
        :key="`${group.key}-${index}`"
        :label="translate(shortcut.descriptionKey)"
        :description="
          shortcut.condition
            ? translate(shortcut.condition.descriptionKey)
            : undefined
        "
      >
        <KeyboardShortcut :keys="shortcut.key.map(keyLabel)" />
      </DmsFieldRow>
    </DmsSectionPanel>

    <p v-if="query && groups.length === 0" class="text-muted text-md">
      {{ t("page.settings.shortcuts.no_results") }}
    </p>
  </div>
</template>
