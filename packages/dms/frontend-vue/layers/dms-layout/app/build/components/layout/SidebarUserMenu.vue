<script setup lang="ts">
import UserIdentity from "./UserIdentity.vue";
import { useSidebarState } from "./sidebarState";
import type { DropdownMenuItem } from "@nuxt/ui";
import { previewPreferences } from "#dms-ui/app/entries/composables/block-preview/previewNavigation";

interface Props {
  collapsed?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  collapsed: false,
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

/** In a mockup, a pick changes the preview alone and never the user's settings. */
const shownColorMode = computed(
  () => previewPreferences.value?.colorMode.value ?? colorModePreference.value,
);

function pickColorMode(mode: ColorModePreference): void {
  if (previewPreferences.value) previewPreferences.value.setColorMode(mode);
  else colorModePreference.value = mode;
}

function pickLanguage(code: string): void {
  if (previewPreferences.value) previewPreferences.value.setLocale(code);
  else void changeLanguage(code);
}

const preferenceItems = computed<DropdownMenuItem[]>(() => [
  {
    label: t("page.settings.appearance.theme_title"),
    icon: THEME_ICON,
    children: COLOR_MODE_ENTRIES.map((entry) => ({
      label: t(entry.labelKey),
      type: "checkbox" as const,
      checked: shownColorMode.value === entry.value,
      onSelect: () => pickColorMode(entry.value),
    })),
  },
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

const menuItems = computed<DropdownMenuItem[][]>(() => [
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
</script>

<template>
  <UDropdownMenu
    :items="menuItems"
    :content="{ side: 'top', align: 'start', sideOffset: 6 }"
    :ui="{ content: 'w-56' }"
  >
    <button
      type="button"
      class="hover:bg-elevated data-[state=open]:bg-elevated flex w-full items-center gap-2.5 rounded-md p-1.5 text-start transition-colors"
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
    </button>

    <template #content-top>
      <UserIdentity
        :name="user?.name"
        :email="user?.email"
        :avatar-src="avatarSrc"
        avatar-size="md"
        class="border-default border-b px-2.5 py-2.5"
      />
    </template>
  </UDropdownMenu>
</template>
