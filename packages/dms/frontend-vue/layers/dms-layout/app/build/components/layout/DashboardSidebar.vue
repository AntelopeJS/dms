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
import { widgetBelongsTo } from "#dms-ui/app/entries/utils/mockupModuleNavigation";
import {
  PREVIEW_NAVIGATION_ATTRIBUTE,
  requestModuleStore,
  requestSectionEdit,
} from "#dms-ui/app/entries/composables/block-preview/previewNavigation";
import {
  MOCKUP_SECTION_EDITING,
  useMockupSectionEditing,
} from "#dms-ui/app/entries/composables/block-preview/useMockupSectionEditing";
import { provide } from "vue";

/**
 * The dashboard's sidebar: the brand, the sidebar widgets, the search, the
 * menu and the account. Given a mockup's `navigation`, the menu is the
 * mockup's alone: its sections, none of the app's own entries. The sections
 * whose category is
 * placed in the footer are pinned at the bottom, above Back and Modules, as
 * the dashboard pins its footer categories. The Modules button is live: it
 * counts the modules the mockup installs and opens their store. While a page
 * of a module is current, the sidebar is inside that module as the dashboard
 * draws it: the module's header over its pages, with a Back entry to the
 * store, and the app's own menu gone. The app's favorites stay out. The
 * widgets are the ones the dashboard has registered, as the real menu draws
 * them; in SaaS mode a workspace switcher over the spec's tenants is drawn
 * above them in place of the widgets of the modules that provide tenancy, and
 * the mockup's own sketches follow them. A widget of a catalog module the
 * mockup lacks (`absentModules`: neither run by the project nor listed by the
 * spec) is not drawn. Everything else is drawn as in the
 * dashboard and acts on nothing. With `lockedCollapsed` it is the real sidebar
 * fixed to its icon rail: no fold control, the size and the mobile menu
 * ignored, and the dashboard's persisted collapsed state read and written by
 * no one.
 */
const props = defineProps<{
  navigation?: PreviewNavigation;
  lockedCollapsed?: boolean;
}>();

const MODULES_PATH = "/modules";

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

const SIDEBAR_UI = {
  root: "min-h-[calc(100svh-var(--dms-sidebar-inset)*2)]",
  body: "*:shrink-0",
};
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

const brandName = computed(() => appConfig.branding?.logo?.alt);
const logoAlt = computed(() =>
  brandName.value
    ? t("navigation.goToBrandHomepage", { name: brandName.value })
    : t("navigation.goToHomepage"),
);
const logoSources = computed(() => {
  const logo = appConfig.branding?.logo;
  return [logo?.default, logo?.collapsed]
    .flatMap((slot) => [slot?.light, slot?.dark])
    .join("|");
});
/**
 * The brand's logo files by the scheme they are drawn for: the sidebar's own
 * background decides which one shows, through `--dms-sidebar-logo-*-display`.
 */
const LOGO_SCHEMES = ["light", "dark"] as const;
const logoSource = (
  scheme: (typeof LOGO_SCHEMES)[number],
  rail: boolean,
): string | undefined => {
  const logo = appConfig.branding?.logo;
  return (rail ? logo?.collapsed : logo?.default)?.[scheme];
};

/** Whether a logo of the brand failed to load, which shows the brand's name in its place until the logos change. */
const isLogoBroken = ref(false);
watch(logoSources, () => {
  isLogoBroken.value = false;
});
/** The brand's name where its logo stood: whole in the full sidebar, its first letter in the rail. */
const brandText = (rail: boolean): string => {
  const name = brandName.value ?? logoAlt.value;
  return rail ? ([...name][0] ?? "").toUpperCase() : name;
};

onMounted(() => window.addEventListener("keydown", closeMobileSidebar));
onBeforeUnmount(() =>
  window.removeEventListener("keydown", closeMobileSidebar),
);

const siteLayout = useSiteLayout();

const favoritePages = useFavoritePages();

const isMockup = computed(() => props.navigation !== undefined);

/** Whether the app's own menu has not arrived yet, which a capture of a page waits on (`aria-busy`). */
const isMenuLoading = computed(() => !siteLayout.siteLayoutTree.value);

provide(
  MOCKUP_SECTION_EDITING,
  useMockupSectionEditing({
    sections: () => props.navigation?.sections ?? [],
    edit: requestSectionEdit,
    t,
    localize: processI18n,
  }),
);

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
/** The module the sidebar draws as inside: the route's, or a mockup's page's. */
const sidebarModule = computed(() => {
  if (isMockup.value) {
    const module = props.navigation?.module;
    if (!module) return undefined;
    return {
      id: module.id,
      icon: module.icon,
      title: processI18n(module.title),
    };
  }
  const module = currentModule.value;
  if (!module) return undefined;
  return {
    id: module.id,
    icon: module.info.icon,
    title: processI18n(module.info.title),
  };
});
const isInModule = computed(() => sidebarModule.value !== undefined);
const { widgets: sidebarWidgets } = useSidebarWidgets();

/** While the frame draws the mockup's workspace switcher, a module that provides tenancy has none of its own widgets drawn: its real switcher would be a second one. */
const tenancyModuleIds = computed(() =>
  props.navigation?.workspace
    ? (props.navigation.modules ?? [])
        .filter((module) => module.tenancy === true)
        .map((module) => module.id)
    : [],
);
const visibleSidebarWidgets = computed(() =>
  sidebarWidgets.value.filter(
    (widget) =>
      isSidebarWidgetVisible(widget, sidebarModule.value?.id) &&
      !tenancyModuleIds.value.some((id) => widgetBelongsTo(widget, id)) &&
      !(props.navigation?.absentModules ?? []).some((id) =>
        widgetBelongsTo(widget, id),
      ),
  ),
);
const widgetsAtPosition = (position: SidebarWidgetPosition) =>
  computed(() =>
    visibleSidebarWidgets.value.filter(
      (widget) => resolveSidebarWidgetPosition(widget) === position,
    ),
  );
const widgetsAboveSearchBar = widgetsAtPosition(
  SidebarWidgetPosition.ABOVE_SEARCH_BAR,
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
  isMockup.value
    ? []
    : withRouteState(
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
  ? computed(() => props.navigation?.modules?.length ?? 0)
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
      exact: true,
      ...(isMockup.value
        ? { onSelect: requestModuleStore, "data-dms-preview-back": "back" }
        : { to: isOwner.value ? MODULES_PATH : homepage }),
    });
  }

  if (isOwner.value) {
    const moduleItem: NavigationMenuItem = {
      fullId: MODULES_FULL_ID,
      label: t("menu.modules"),
      icon: MODULES_ICON,
      exact: true,
      ...(isMockup.value
        ? {
            onSelect: requestModuleStore,
            active: props.navigation?.store === true,
            "aria-current": props.navigation?.store ? "page" : undefined,
            "data-dms-preview-modules": "modules",
          }
        : { to: MODULES_PATH }),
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
  <UButton
    v-if="sidebarOpen"
    type="button"
    color="neutral"
    variant="ghost"
    aria-hidden="true"
    tabindex="-1"
    class="bg-elevated/75 hover:bg-elevated/75 active:bg-elevated/75 fixed inset-0 z-40 rounded-none p-0 lg:hidden"
    v-bind="mockupAttrs"
    @click="closeMobileSidebar()"
  />

  <UDashboardSidebar
    v-model:collapsed="sidebarCollapsed"
    data-dms-persistent-sidebar
    :aria-busy="isMenuLoading ? 'true' : undefined"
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
    class="dms-sidebar"
    :class="{
      'fixed inset-y-0 start-0 z-50 flex w-70 max-w-[85vw] shadow-xl':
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
        :aria-label="isLogoBroken ? logoAlt : undefined"
      >
        <span
          v-if="isLogoBroken"
          class="text-highlighted min-w-0 truncate font-semibold"
          data-dms-sidebar-brand-name
        >
          {{ brandText(isRail(sidebarRail)) }}
        </span>
        <template v-else>
          <img
            v-for="scheme in LOGO_SCHEMES"
            :key="scheme"
            :src="logoSource(scheme, isRail(sidebarRail))"
            :class="[
              isRail(sidebarRail) ? 'size-5' : 'h-8 w-auto',
              `dms-sidebar-logo-${scheme}`,
            ]"
            class="object-contain"
            :alt="logoAlt"
            @error="isLogoBroken = true"
          />
        </template>
      </DmsLink>
    </template>

    <template #default="{ collapsed: sidebarRail }">
      <div v-if="navigation?.workspace" data-dms-preview-workspace-switcher>
        <MockupWorkspaceSwitcher
          :workspace="navigation.workspace"
          :collapsed="isRail(sidebarRail)"
        />
      </div>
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
        class="border-default text-dimmed hover:border-accented hover:text-muted text-md border-thin h-8 w-full justify-start rounded-md bg-(--dms-bg-field) py-0 ps-2.5 pe-1.5 font-normal ring-0 hover:bg-(--dms-bg-field)"
        :ui="{
          base: 'gap-2',
          leadingIcon: 'size-3.75',
          trailing:
            '[&>kbd]:border-accented [&>kbd]:text-muted [&>kbd]:h-5 [&>kbd]:rounded-sm [&>kbd]:border-thin [&>kbd]:border-b-thick [&>kbd]:bg-(--ui-bg) [&>kbd]:px-1.25 [&>kbd]:text-2xs [&>kbd]:font-medium [&>kbd]:tracking-normal [&>kbd]:ring-0',
        }"
      />

      <div
        v-if="sidebarModule"
        class="border-primary/35 bg-primary/5 border-thin flex items-center gap-2.5 rounded-md px-2 py-1.75"
        :class="{ 'justify-center': isRail(sidebarRail) }"
        :data-dms-preview-module="isMockup ? sidebarModule.id : undefined"
      >
        <span
          class="bg-primary/10 text-primary grid size-7 shrink-0 place-items-center rounded-md"
        >
          <UIcon :name="sidebarModule.icon" class="size-4" />
        </span>
        <span
          v-if="!isRail(sidebarRail)"
          class="text-highlighted text-md min-w-0 truncate font-semibold"
        >
          {{ sidebarModule.title }}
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
      <MockupSidebarMenu
        v-if="navigation"
        v-model:open="openCategories"
        placement="footer"
        class="w-full"
        :navigation="navigation"
        :collapsed="isRail(sidebarRail)"
      />
      <DmsNavigationMenu
        v-if="footerGroups.length > 0"
        v-model="openCategories"
        :collapsed="isRail(sidebarRail)"
        :items="footerGroups"
        orientation="vertical"
        class="w-full"
      />
      <DmsSidebarUserMenu
        :preview="isMockup"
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
