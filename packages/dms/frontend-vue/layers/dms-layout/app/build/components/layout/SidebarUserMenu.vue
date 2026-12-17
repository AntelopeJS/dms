<script setup lang="ts">
import UserIdentity from "./UserIdentity.vue";
import { useSidebarState } from "./sidebarState";
import type { DropdownMenuItem } from "@nuxt/ui";
import {
  previewPreferences,
  requestPreviewPage,
} from "#dms-ui/app/entries/composables/block-preview/previewNavigation";
import { SETTINGS_ROOT_PAGE_ID } from "#dms-ui/app/entries/utils/mockupSettings";

interface Props {
  collapsed?: boolean;
  /** Drawn in a mockup's frame: its Settings entry opens the settings root in the viewer, its language changes the frame alone, its theme is greyed out as the viewer's own theme applies, and no other entry acts. */
  preview?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  collapsed: false,
  preview: false,
});

const LOGOUT_ICON = "i-ph-sign-out-light";
const TRIGGER_ICON = "i-ph-caret-up-down-light";
const THEME_ICON = "i-ph-circle-half-light";
const LANGUAGE_ICON = "i-ph-translate-light";

interface ColorModeEntry {
  value: ColorModePreference;
  labelKey: string;
}

const COLOR_MODE_ENTRIES: ColorModeEntry[] = [
  { value: "system", labelKey: "page.settings.appearance.system" },
  { value: "light", labelKey: "page.settings.appearance.light" },
  { value: "dark", labelKey: "page.settings.appearance.dark" },
];

const { t, locale } = useI18n();
const route = useDmsRoute();
const { user } = useCurrentUser();
const { logout } = useLogout();
const colorModePreference = useColorModePreference();
const forcedColorMode = useForcedColorMode();
const forcedColorModeReason = useForcedColorModeReason();
const { uniqueLocales } = useUniqueLocales();
const { changeLanguage } = useUserLanguage();
const { open: sidebarOpen } = useSidebarState();

const avatarUrls = useFileReadUrls();
const avatarKey = computed(() => user.value?.avatar?.key);
const avatarSrc = computed(() =>
  avatarKey.value ? avatarUrls.getUrl(avatarKey.value) : undefined,
);
watch(avatarKey, (key) => key && void avatarUrls.resolve(key), {
  immediate: true,
});

const isOnSettings = computed(
  () =>
    route.path === SETTINGS_ROUTE ||
    route.path.startsWith(`${SETTINGS_ROUTE}/`),
);

/** Whether the menu is drawn in a mockup's frame, where the viewer owns the theme and a language pick changes the frame alone. */
const isInPreview = computed(
  () => props.preview || previewPreferences.value !== undefined,
);

function pickColorMode(mode: ColorModePreference): void {
  colorModePreference.value = mode;
}

function pickLanguage(code: string): void {
  if (previewPreferences.value) previewPreferences.value.setLocale(code);
  else if (!props.preview) void changeLanguage(code);
}

/** The entry drawn as picked: the design system's only mode while it fixes one, else the user's choice. */
const selectedColorMode = computed(
  () => forcedColorMode.value ?? colorModePreference.value,
);

const themeItem = computed<DropdownMenuItem>(() => ({
  label: t("page.settings.appearance.theme_title"),
  description: forcedColorModeReason.value,
  icon: THEME_ICON,
  children: COLOR_MODE_ENTRIES.map((entry) => ({
    label: t(entry.labelKey),
    type: "checkbox" as const,
    checked: selectedColorMode.value === entry.value,
    disabled: forcedColorMode.value !== undefined,
    onSelect: () => pickColorMode(entry.value),
  })),
}));

const preferenceItems = computed<DropdownMenuItem[]>(() => [
  isInPreview.value ? inertItem(themeItem.value) : themeItem.value,
  {
    label: t("page.settings.overview.language"),
    icon: LANGUAGE_ICON,
    children: uniqueLocales.value.map((language) => ({
      label: language.name,
      type: "checkbox" as const,
      checked: locale.value === language.code,
      onSelect: () => pickLanguage(language.code),
    })),
  },
]);

/** An entry the mockup's menu draws and nothing acts on. */
function inertItem(item: DropdownMenuItem): DropdownMenuItem {
  return { ...item, disabled: true };
}

/**
 * The menu in a mockup: the entries are the real menu's. Settings asks the
 * viewer to open the real settings root and the language changes the frame
 * alone, through {@link previewPreferences}. The theme is drawn greyed out,
 * the viewer's own theme applying. The rest are drawn and change nothing, as
 * in the app's own menu around them.
 */
const previewMenuItems = computed<DropdownMenuItem[][]>(() => [
  ACCOUNT_MENU_ENTRIES.map((entry) =>
    entry.to === SETTINGS_ROUTE
      ? {
          label: t(entry.labelKey),
          icon: entry.icon,
          onSelect: () => requestPreviewPage(SETTINGS_ROOT_PAGE_ID),
        }
      : inertItem({ label: t(entry.labelKey), icon: entry.icon }),
  ),
  preferenceItems.value,
  [
    inertItem({
      label: t("button.logout"),
      icon: LOGOUT_ICON,
      color: "error",
    }),
  ],
]);

const dashboardMenuItems = computed<DropdownMenuItem[][]>(() => [
  ACCOUNT_MENU_ENTRIES.map((entry) => ({
    label: t(entry.labelKey),
    icon: entry.icon,
    to: entry.to,

    onSelect: () => {
      sidebarOpen.value = false;
    },
  })),
  preferenceItems.value,
  [
    {
      label: t("button.logout"),
      icon: LOGOUT_ICON,
      color: "error",
      onSelect: () => {
        void logout();
      },
    },
  ],
]);

const menuItems = computed(() =>
  props.preview ? previewMenuItems.value : dashboardMenuItems.value,
);
</script>

<template>
  <UDropdownMenu
    :items="menuItems"
    :content="{ side: 'top', align: 'start', sideOffset: 6 }"
    :ui="{ content: 'w-56' }"
  >
    <DmsRowButton
      class="data-[state=open]:bg-elevated gap-2.5 rounded-md p-1.5"
      :class="{
        'justify-center': props.collapsed,
        'bg-elevated': isOnSettings,
      }"
      :aria-label="user?.name"
      :data-active="isOnSettings || undefined"
    >
      <UAvatar
        v-if="props.collapsed"
        :src="avatarSrc"
        :alt="user?.name"
        size="sm"
      />
      <template v-else>
        <UserIdentity
          :name="user?.name"
          :email="user?.email"
          :avatar-src="avatarSrc"
        />
        <UIcon :name="TRIGGER_ICON" class="text-dimmed size-4 shrink-0" />
      </template>
    </DmsRowButton>

    <template #content-top>
      <UserIdentity
        :name="user?.name"
        :email="user?.email"
        :avatar-src="avatarSrc"
        avatar-size="md"
        class="border-default border-b-thin px-2.5 py-2.5"
      />
    </template>
  </UDropdownMenu>
</template>
