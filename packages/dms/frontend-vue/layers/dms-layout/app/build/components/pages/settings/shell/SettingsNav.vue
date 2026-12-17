<script setup lang="ts">
import { tv } from "#dms-ui/app/entries/utils/tv";
import { EYEBROW_CLASS } from "#dms-ui/app/entries/utils/eyebrow";
import { usePermissionPreview } from "#dms-core/app/entries/composables/auth/usePermissionPreview";
import {
  PREVIEW_NAVIGATION_ATTRIBUTE,
  requestPreviewPage,
} from "#dms-ui/app/entries/composables/block-preview/previewNavigation";
import { useNavBadges } from "#dms-ui/app/entries/composables/navigation/useNavBadges";
import { mockupPageHref } from "#dms-ui/app/entries/utils/mockupLinks";
import { SETTINGS_ROOT_PAGE_ID } from "#dms-ui/app/entries/utils/mockupSettings";
import { navBadgeClass } from "#dms-ui/app/entries/utils/navBadge";
import DmsSearchInput from "#dms-ui/app/entries/components/form/SearchInput";
import {
  findActiveSettingsPath,
  useSettingsNavigation,
  type SettingsNavGroup,
  type SettingsNavPage,
} from "../../../../composables/settings/useSettingsNavigation";

const SETTINGS_INDEX_PATH = "/settings";
const ALL_SETTINGS_ICON = "i-ph-squares-four";

const theme = tv({
  slots: {
    root: "flex gap-1.5 overflow-x-auto no-scrollbar max-lg:-mx-4 max-lg:px-4 lg:grid lg:gap-4.5 lg:overflow-visible",
    title:
      "hidden px-2.5 text-lg font-semibold tracking-tight text-highlighted lg:block",
    search: "hidden lg:block",
    group: "contents lg:grid lg:gap-px",
    groupLabel: `${EYEBROW_CLASS} hidden px-2.5 pb-1.5 text-dimmed lg:block`,
    item: "flex h-8 shrink-0 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium whitespace-nowrap text-muted transition-colors hover:bg-elevated hover:text-highlighted max-lg:border-thin max-lg:border-default",
    itemIcon: "size-4.25 shrink-0",
    itemLabel: "min-w-0 truncate",
    trailBadge: "ms-auto hidden lg:inline",
    trailDot: "ms-auto hidden size-1.75 shrink-0 rounded-pill lg:block",
    empty: "hidden px-2.5 text-xs text-muted lg:block",
    previewLock: "ms-auto size-3.5 shrink-0",
  },
  variants: {
    active: {
      true: {
        item: "bg-(--dms-nav-active-bg) font-semibold text-(--dms-nav-active-text) inset-ring inset-ring-(--dms-nav-active-border) hover:bg-(--dms-nav-active-bg) hover:text-(--dms-nav-active-text) max-lg:border-primary/35",
      },
    },
    status: {
      success: { trailDot: "bg-success" },
      warning: { trailDot: "bg-warning" },
      error: { trailDot: "bg-error" },
    },

    previewState: {
      hidden: {
        item: "text-muted dms-hatch-locked",
        previewLock: "text-error",
      },
      partial: {
        item: "dms-hatch-partial",
        previewLock: "text-warning",
      },
    },
  },
});

const SETTINGS_INDEX_ID = "settings";

/**
 * The navigation of the settings pages the viewer can open, from the
 * site layout. A caller that draws a mockup's settings, as a mockup
 * preview does, gives its own `groups` in place of them, and the id of the
 * page `active` among them in place of the route's path. Such a navigation
 * acts, and routes nowhere: an entry hands the page it names to the viewer
 * that embeds the preview, which opens it.
 */
const props = defineProps<{
  groups?: SettingsNavGroup[];
  active?: string;
}>();

const ui = computed(() => theme());

const { t } = useI18n();
const { processI18n } = useTranslation();
const route = useDmsRoute();
const siteGroups = useSettingsNavigation().groups;
const groups = computed(() => props.groups ?? siteGroups.value);

const isPreview = computed(() => props.groups !== undefined);
/** Lets a click on the navigation through while the preview inspects its blocks. */
const previewAttrs = computed(() =>
  isPreview.value ? { [PREVIEW_NAVIGATION_ATTRIBUTE]: "" } : {},
);

function pick(event: MouseEvent, id: string): void {
  if (!isPreview.value) return;
  event.preventDefault();
  requestPreviewPage(id);
}

const allSettingsTo = computed(() =>
  isPreview.value ? mockupPageHref(SETTINGS_ROOT_PAGE_ID) : SETTINGS_INDEX_PATH,
);
const isAllSettingsActive = computed(() =>
  isPreview.value
    ? props.active === SETTINGS_ROOT_PAGE_ID
    : route.path === SETTINGS_INDEX_PATH,
);

const query = ref("");

const matchesQuery = (page: SettingsNavPage, needle: string): boolean =>
  [page.label, page.description].some((text) =>
    processI18n(text).toLocaleLowerCase().includes(needle),
  );

const visibleGroups = computed<SettingsNavGroup[]>(() => {
  const needle = query.value.trim().toLocaleLowerCase();
  if (!needle) return groups.value;
  return groups.value
    .map((group) => ({
      ...group,
      pages: group.pages.filter((page) => matchesQuery(page, needle)),
    }))
    .filter((group) => group.pages.length > 0);
});

const activePath = computed(() =>
  findActiveSettingsPath(
    route.path,
    groups.value.flatMap((group) => group.pages.map((page) => page.to)),
  ),
);
const isActive = (page: SettingsNavPage): boolean =>
  props.groups ? page.fullId === props.active : activePath.value === page.to;

const navRoot = useTemplateRef<HTMLElement>("navRoot");
function revealActiveItem(): void {
  const root = navRoot.value;
  if (!root || root.scrollWidth <= root.clientWidth) return;
  const item = root.querySelector<HTMLElement>('[aria-current="page"]');
  if (!item) return;
  const itemBox = item.getBoundingClientRect();
  const rootBox = root.getBoundingClientRect();
  root.scrollLeft +=
    itemBox.left - rootBox.left - (root.clientWidth - itemBox.width) / 2;
}
onMounted(revealActiveItem);
watch(() => route.path, revealActiveItem, { flush: "post" });

const { navBadgeOf } = useNavBadges();
const badgeOf = (page: SettingsNavPage) => navBadgeOf(page);
const badgeClass = (page: SettingsNavPage): string =>
  navBadgeClass(badgeOf(page)?.tone);

const preview = usePermissionPreview();
const PREVIEW_STATE_LABELS = {
  hidden: "page.settings.roles.preview.menu_hidden",
  partial: "page.settings.roles.preview.menu_partial",
} as const;
const previewStateLabel = (
  state: keyof typeof PREVIEW_STATE_LABELS | null,
): string | undefined =>
  state
    ? t(PREVIEW_STATE_LABELS[state], {
        role: preview.session.value?.roleName ?? "",
      })
    : undefined;
</script>

<template>
  <nav
    ref="navRoot"
    v-bind="previewAttrs"
    :class="ui.root()"
    :aria-label="t('page.settings.title')"
  >
    <h2 :class="ui.title()">{{ t("page.settings.title") }}</h2>

    <!-- "/" belongs to this search on every settings page; a page with a
      search of its own focuses it with ⌘ / or Ctrl / instead, never "/". -->
    <DmsSearchInput
      v-model="query"
      :placeholder="t('page.settings.shell.search_placeholder')"
      shortcut="nav"
      size="sm"
      :class="ui.search()"
    />

    <DmsLink
      :to="allSettingsTo"
      :class="
        ui.item({
          active: isAllSettingsActive,
          previewState: preview.entryState(SETTINGS_INDEX_ID) ?? undefined,
        })
      "
      :aria-current="isAllSettingsActive ? 'page' : undefined"
      @click="pick($event, SETTINGS_ROOT_PAGE_ID)"
    >
      <UIcon :name="ALL_SETTINGS_ICON" :class="ui.itemIcon()" />
      <span :class="ui.itemLabel()">
        {{ t("page.settings.shell.all_settings") }}
      </span>
      <UIcon
        v-if="preview.entryState(SETTINGS_INDEX_ID)"
        name="i-ph-lock-simple"
        :class="
          ui.previewLock({
            previewState: preview.entryState(SETTINGS_INDEX_ID) ?? undefined,
          })
        "
        role="img"
        :aria-label="previewStateLabel(preview.entryState(SETTINGS_INDEX_ID))"
      />
    </DmsLink>

    <div v-for="group in visibleGroups" :key="group.id" :class="ui.group()">
      <span :class="ui.groupLabel()">{{ processI18n(group.label) }}</span>
      <DmsLink
        v-for="page in group.pages"
        :key="page.fullId"
        :to="page.to"
        :class="
          ui.item({
            active: isActive(page),
            previewState: preview.entryState(page.fullId) ?? undefined,
          })
        "
        :aria-current="isActive(page) ? 'page' : undefined"
        @click="pick($event, page.fullId)"
      >
        <UIcon :name="page.icon" :class="ui.itemIcon()" />
        <span :class="ui.itemLabel()">{{ processI18n(page.label) }}</span>
        <UIcon
          v-if="preview.entryState(page.fullId)"
          name="i-ph-lock-simple"
          :class="
            ui.previewLock({
              previewState: preview.entryState(page.fullId) ?? undefined,
            })
          "
          role="img"
          :aria-label="previewStateLabel(preview.entryState(page.fullId))"
        />
        <span
          v-else-if="badgeOf(page)"
          :class="ui.trailBadge({ class: badgeClass(page) })"
        >
          {{ badgeOf(page)?.label }}
        </span>
        <span
          v-else-if="page.status && page.status !== 'neutral'"
          :class="ui.trailDot({ status: page.status })"
          role="img"
        />
      </DmsLink>
    </div>

    <p v-if="query && visibleGroups.length === 0" :class="ui.empty()">
      {{ t("page.settings.shell.no_results") }}
    </p>
  </nav>
</template>
