<script setup lang="ts">
import type { NavigationMenuItem } from "@nuxt/ui";
import {
  convertSiteLayoutTreeToTreeItems,
  convertSiteLayoutTreeToTreeItemsForModule,
} from "#dms-ui/app/entries/types/tree";
import {
  isSidebarWidgetVisible,
  resolveSidebarWidgetPosition,
  SidebarWidgetPosition,
} from "../../../composables/useSidebarWidgets";
import { useSidebarState } from "./sidebarState";
import { useKeyboardPlatform } from "#dms-ui/app/composables/global/keyboardPlatform";
import { useMediaQuery } from "@vueuse/core";
import DmsSidebarUserMenu from "./SidebarUserMenu.vue";
import MockupSidebarMenu from "./MockupSidebarMenu.vue";
import BlockPreviewSketch from "#dms-ui/app/entries/components/block-preview/BlockPreviewSketch";
import MockupWorkspaceSwitcher from "#dms-ui/app/entries/components/block-preview/MockupWorkspaceSwitcher";
import { useInstalledModuleCount } from "../../../composables/page/useInstalledModules";
import type { PreviewNavigation } from "#dms-ui/app/entries/utils/blockPreview";
import { PREVIEW_NAVIGATION_ATTRIBUTE } from "#dms-ui/app/entries/composables/block-preview/previewNavigation";

/**
 * The dashboard's sidebar: the brand, the sidebar widgets, the search, the
 * menu and the account. Given a mockup's `navigation`, the app's own menu is
 * drawn first and acts on nothing, then the mockup's menu: its sections and
 * its modules, each a menu root with its sub-sections. The app's favorites
 * stay out, and the mockup's widget sketches follow the app's widgets; in
 * SaaS mode its workspace switcher takes the place of dms-saas's own;
 * everything else is drawn as in the dashboard and acts on nothing. With `lockedCollapsed` it
 * is the real sidebar fixed to its icon rail: no fold control, the size and
 * the mobile menu ignored, and the dashboard's persisted collapsed state read
 * and written by no one.
 */
const props = defineProps<{
  navigation?: PreviewNavigation;
  lockedCollapsed?: boolean;
}>();

const MODULES_PATH = "/modules";

/** The sidebar widget of dms-saas a mockup in SaaS mode replaces with its own switcher. */
const SAAS_SWITCHER_WIDGET = "saas:workspace-switcher";

const MODULES_FULL_ID = "modules";
const MODULES_TREE_KEY = "modules";
const MODULES_ICON = "i-ph-squares-four-light";
const BACK_ICON = "i-ph-arrow-left-light";
const ESCAPE_KEY = "Escape";
const SIDEBAR_DEFAULT_WIDTH_PX = 240;
const SIDEBAR_MIN_WIDTH_PX = 200;
const SIDEBAR_MAX_WIDTH_PX = 320;
const SIDEBAR_COLLAPSED_WIDTH_PX = 60;
const SEARCH_SHORTCUT_KEYS = ["meta", "k"];
const DESKTOP_QUERY = "(min-width: 1024px)";

const SIDEBAR_UI = { body: "*:shrink-0" };
/** A mockup's sidebar takes its frame's height and never holds it up, so the frame shrinks with its page. */
const MOCKUP_SIDEBAR_UI = { ...SIDEBAR_UI, root: "min-h-0" };

const { t } = useI18n();
const appConfig = useDmsAppConfig();
const { processI18n } = useTranslation();
const route = useDmsRoute();
const { open: dashboardOpen, collapsed: dashboardCollapsed } =
  useSidebarState();
const sidebarOpen = computed({
  get: () => dashboardOpen.value && !props.lockedCollapsed,
  set: (open) => {
    dashboardOpen.value = open;
  },
});
const sidebarCollapsed = computed({
  get: () => props.lockedCollapsed || dashboardCollapsed.value,
  set: (collapsed) => {
    if (!props.lockedCollapsed) dashboardCollapsed.value = collapsed;
  },
});
const { formatShortcut } = useKeyboardPlatform();

const searchShortcutHint = computed(() => formatShortcut(SEARCH_SHORTCUT_KEYS));

const searchTooltip = computed(() => ({ kbds: [searchShortcutHint.value] }));

function closeMobileSidebar(event?: KeyboardEvent): void {
  if (event && event.key !== ESCAPE_KEY) return;
  sidebarOpen.value = false;
}

const isDesktop = useMediaQuery(DESKTOP_QUERY);
watch(isDesktop, (desktop) => {
  if (desktop) sidebarOpen.value = false;
});

watch(
  () => [route.path, props.navigation?.active],
  () => closeMobileSidebar(),
);

function closeOnLinkClick(event: MouseEvent): void {
  if (!sidebarOpen.value) return;
  if (event.target instanceof Element && event.target.closest("a[href]")) {
    closeMobileSidebar();
  }
}

const isRail = (collapsed: boolean): boolean =>
  props.lockedCollapsed || (collapsed && !sidebarOpen.value);

onMounted(() => window.addEventListener("keydown", closeMobileSidebar));
onBeforeUnmount(() =>
  window.removeEventListener("keydown", closeMobileSidebar),
);

const siteLayout = useSiteLayout();

const favoritePages = useFavoritePages();

const isMockup = computed(() => props.navigation !== undefined);

if (!isMockup.value) {
  favoritePages.cleanupInvalidFavorites((path) =>
    isFavoritePathValid(path, siteLayout.findMatchingRoute),
  );
}

/** What a mockup's sidebar puts on everything it draws but its own pages: drawn, never acting. */
const chromeAttrs = computed(() => (isMockup.value ? { inert: true } : {}));
const mockupAttrs = computed(() =>
  isMockup.value ? { [PREVIEW_NAVIGATION_ATTRIBUTE]: "" } : {},
);

const isOwner = useIsOwner();
const currentModule = useCurrentModule();
const isInModule = computed(() => currentModule.value !== null);
const { widgets: sidebarWidgets } = useSidebarWidgets();

const visibleSidebarWidgets = computed(() =>
  sidebarWidgets.value.filter((widget) =>
    isSidebarWidgetVisible(widget, currentModule.value?.id),
  ),
);
const widgetsAtPosition = (position: SidebarWidgetPosition) =>
  computed(() =>
    visibleSidebarWidgets.value.filter(
      (widget) => resolveSidebarWidgetPosition(widget) === position,
    ),
  );
const widgetsAtTop = widgetsAtPosition(SidebarWidgetPosition.ABOVE_SEARCH_BAR);
const widgetsAboveSearchBar = computed(() =>
  widgetsAtTop.value.filter(
    (widget) =>
      !(props.navigation?.workspace && widget.id === SAAS_SWITCHER_WIDGET),
  ),
);
const widgetsBelowSearchBar = widgetsAtPosition(
  SidebarWidgetPosition.BELOW_SEARCH_BAR,
);
const homepage = useHomepage();

const currentFullId = computed(() => {
  const match = siteLayout.findMatchingRouteOrCategory(route.path);
  return match?.metadata.fullId ?? null;
});

const currentRoute = computed<MenuRouteState>(() => ({
  path: route.path,
  query: route.query,
}));

const moduleRootNode = computed(() => {
  if (!currentModule.value || !siteLayout.siteLayoutTree.value) {
    return null;
  }
  const modulesNode =
    siteLayout.siteLayoutTree.value.children[MODULES_TREE_KEY];
  if (!modulesNode) return null;
  for (const childId of modulesNode.childrenOrders) {
    const child = modulesNode.children[childId];
    if (child?.isModuleRoot && child.id === currentModule.value.id) {
      return child;
    }
  }
  return null;
});

const favoriteItems = computed((): NavigationMenuItem[][] => {
  if (isInModule.value) {
    return [];
  }

  if (favoritePages.sortedFavorites.value.length === 0) {
    return [];
  }

  return [
    [
      {
        label: t("menu.favorites"),
        icon: "i-ph-star-light",
        defaultOpen: true,
        children: favoritePages.sortedFavorites.value.map(
          (favorite): DmsMenuItem => ({
            fullId: siteLayout.findMatchingRoute(
              stripQueryAndHash(favorite.path),
            )?.metadata.fullId,
            label: processI18n(favorite.title),
            icon: favorite.icon || DEFAULT_PAGE_ICON,
            to: favorite.path,
          }),
        ),
      },
    ],
  ];
});

function withRouteState(menuItems: NavigationMenuItem[][]) {
  return applyMenuRouteState(
    translateMenuItems(menuItems, processI18n),
    currentFullId.value,
    currentRoute.value,
  );
}

const items = computed((): NavigationMenuItem[][] =>
  withRouteState(
    isInModule.value
      ? convertSiteLayoutTreeToTreeItemsForModule(moduleRootNode.value)
      : convertSiteLayoutTreeToTreeItems(siteLayout.siteLayoutTree.value),
  ),
);

const pinnedItems = computed((): NavigationMenuItem[][] =>
  isMockup.value
    ? []
    : withRouteState(
        convertSiteLayoutTreeToTreeItems(
          siteLayout.siteLayoutTree.value,
          "footer",
        ),
      ),
);

const openCategories = ref<string[]>([]);

watch(
  () => [...items.value, ...pinnedItems.value],
  (menuItems) => {
    const requiredIds = collectOpenItemIds(menuItems);
    const current = new Set(openCategories.value);
    for (const id of requiredIds) {
      current.add(id);
    }
    openCategories.value = [...current];
  },
  { immediate: true },
);

const moduleCount = isMockup.value
  ? computed(() => 0)
  : useInstalledModuleCount();

/** A mockup's sidebar draws the app's menu but not its favorites, which belong to the dashboard's user. */
const shownFavoriteItems = computed(() =>
  isMockup.value ? [] : favoriteItems.value,
);

const footerItems = computed((): NavigationMenuItem[] => {
  const result: NavigationMenuItem[] = [];

  if (isInModule.value) {
    result.push({
      label: t("menu.back"),
      icon: BACK_ICON,
      to: isOwner.value ? MODULES_PATH : homepage,
      exact: true,
    });
  }

  if (isOwner.value) {
    const moduleItem: NavigationMenuItem = {
      fullId: MODULES_FULL_ID,
      label: t("menu.modules"),
      to: MODULES_PATH,
      icon: MODULES_ICON,
      exact: true,
    };
    if (moduleCount.value > 0) {
      moduleItem.badge = {
        label: String(moduleCount.value),
        color: "neutral",
        variant: "subtle",
        size: "sm",
      };
    }
    result.push(moduleItem);
  }

  return result;
});

const footerGroups = computed((): NavigationMenuItem[][] =>
  [...pinnedItems.value, footerItems.value].filter((group) => group.length > 0),
);
</script>

<template>
  <button
    v-if="sidebarOpen"
    type="button"
    aria-hidden="true"
    tabindex="-1"
    class="bg-elevated/75 fixed inset-0 z-40 lg:hidden"
    v-bind="mockupAttrs"
    @click="closeMobileSidebar()"
  />

  <UDashboardSidebar
    v-model:collapsed="sidebarCollapsed"
    data-dms-persistent-sidebar
    v-bind="mockupAttrs"
    :open="false"
    :default-size="SIDEBAR_DEFAULT_WIDTH_PX"
    :min-size="SIDEBAR_MIN_WIDTH_PX"
    :max-size="SIDEBAR_MAX_WIDTH_PX"
    :collapsed-size="SIDEBAR_COLLAPSED_WIDTH_PX"
    :toggle="false"
    :ui="isMockup ? MOCKUP_SIDEBAR_UI : SIDEBAR_UI"
    collapsible
    :resizable="!isMockup && !lockedCollapsed"
    class="bg-(--dms-bg-sidebar)"
    :class="{
      'fixed inset-y-0 start-0 z-50 flex w-[280px] max-w-[85vw] shadow-xl':
        sidebarOpen,
    }"
    @click="closeOnLinkClick"
  >
    <template #header="{ collapsed: sidebarRail }">
      <DmsLink
        v-bind="chromeAttrs"
        :to="homepage"
        class="flex w-full items-center"
        :class="{ 'justify-center': isRail(sidebarRail) }"
      >
        <UColorModeImage
          :light="
            isRail(sidebarRail)
              ? appConfig.branding?.logo?.collapsed.light
              : appConfig.branding?.logo?.default.light
          "
          :dark="
            isRail(sidebarRail)
              ? appConfig.branding?.logo?.collapsed.dark
              : appConfig.branding?.logo?.default.dark
          "
          :class="isRail(sidebarRail) ? 'size-7' : 'h-12 w-auto'"
          class="object-contain"
          :alt="
            appConfig.branding?.logo?.alt
              ? t('navigation.goToBrandHomepage', {
                  name: appConfig.branding.logo.alt,
                })
              : t('navigation.goToHomepage')
          "
        />
      </DmsLink>
    </template>

    <template #default="{ collapsed: sidebarRail }">
      <MockupWorkspaceSwitcher
        v-if="navigation?.workspace"
        :workspace="navigation.workspace"
        :collapsed="isRail(sidebarRail)"
      />
      <component
        :is="widget.component"
        v-for="widget in widgetsAboveSearchBar"
        :key="widget.id"
        v-bind="chromeAttrs"
        :collapsed="isRail(sidebarRail)"
      />

      <UDashboardSearchButton
        v-bind="chromeAttrs"
        :collapsed="isRail(sidebarRail)"
        :label="t('commandPalette.button')"
        :kbds="[searchShortcutHint]"
        :tooltip="searchTooltip"
        icon="i-ph-magnifying-glass-light"
        variant="outline"
        class="border-default text-dimmed hover:border-accented hover:text-muted h-8 w-full justify-start rounded-md border bg-(--dms-bg-field) py-0 ps-2.5 pe-1.5 text-[13px] font-normal ring-0 hover:bg-(--dms-bg-field)"
        :ui="{
          base: 'gap-2',
          leadingIcon: 'size-[15px]',
          trailing:
            '[&>kbd]:border-accented [&>kbd]:text-muted [&>kbd]:h-5 [&>kbd]:rounded-[5px] [&>kbd]:border [&>kbd]:border-b-2 [&>kbd]:bg-(--ui-bg) [&>kbd]:px-[5px] [&>kbd]:text-[11px] [&>kbd]:font-medium [&>kbd]:tracking-normal [&>kbd]:ring-0',
        }"
      />

      <div
        v-if="currentModule"
        class="border-primary/35 bg-primary/5 flex items-center gap-2.5 rounded-md border px-2 py-[7px]"
        :class="{ 'justify-center': isRail(sidebarRail) }"
      >
        <span
          class="bg-primary/10 text-primary grid size-7 shrink-0 place-items-center rounded-[7px]"
        >
          <UIcon :name="currentModule.info.icon" class="size-4" />
        </span>
        <span
          v-if="!isRail(sidebarRail)"
          class="text-highlighted min-w-0 truncate text-[13px] font-semibold"
        >
          {{ processI18n(currentModule.info.title) }}
        </span>
      </div>

      <component
        :is="widget.component"
        v-for="widget in widgetsBelowSearchBar"
        :key="widget.id"
        v-bind="chromeAttrs"
        :collapsed="isRail(sidebarRail)"
      />

      <template v-if="!isRail(sidebarRail)">
        <div
          v-for="widget in navigation?.widgets"
          :key="widget.id"
          :data-dms-preview-sidebar-widget="widget.id"
        >
          <BlockPreviewSketch :sketch="widget" />
        </div>
      </template>

      <DmsNavigationMenu
        v-if="shownFavoriteItems.length > 0"
        :collapsed="isRail(sidebarRail)"
        :items="shownFavoriteItems"
        orientation="vertical"
      />

      <DmsNavigationMenu
        v-model="openCategories"
        v-bind="chromeAttrs"
        :collapsed="isRail(sidebarRail)"
        :items="items"
        orientation="vertical"
      />
      <MockupSidebarMenu
        v-if="navigation"
        v-model:open="openCategories"
        :navigation="navigation"
        :collapsed="isRail(sidebarRail)"
      />
    </template>

    <template #footer="{ collapsed: sidebarRail }">
      <DmsNavigationMenu
        v-if="footerGroups.length > 0"
        v-model="openCategories"
        v-bind="chromeAttrs"
        :collapsed="isRail(sidebarRail)"
        :items="footerGroups"
        orientation="vertical"
        class="w-full"
      />
      <DmsSidebarUserMenu
        v-bind="chromeAttrs"
        :collapsed="isRail(sidebarRail)"
      />
    </template>
  </UDashboardSidebar>

  <DmsDashboardSearch v-if="!navigation" />
</template>

<style>
[data-slot="toggle"][aria-label$="sidebar"] {
  display: none !important;
}
</style>
