<script setup lang="ts">
import type { BreadcrumbItem } from "@nuxt/ui";
import BlockPreviewSketch from "#dms-ui/app/entries/components/block-preview/BlockPreviewSketch";
import {
  PREVIEW_NAVIGATION_ATTRIBUTE,
  requestPreviewPage,
} from "#dms-ui/app/entries/composables/block-preview/previewNavigation";
import type {
  PreviewNavigation,
  PreviewTopBarAction,
} from "#dms-ui/app/entries/utils/blockPreviewNavigation";
import { widgetBelongsTo } from "#dms-ui/app/entries/utils/mockupModuleNavigation";
import {
  BUILDER_ACTION_ID,
  useHeaderActions,
} from "../../../composables/useHeaderActions";
import PreviewTopBarBadge from "./PreviewTopBarBadge.vue";
import { HOME_ICON, TOOLBAR_BUTTON_CLASS } from "./dashboardNavbar";
import { useSidebarState } from "./sidebarState";

/**
 * The dashboard's top bar as a mockup draws it above a page: the navbar of
 * `DashboardHeader` with static data, so the mockup looks as the page will.
 * Nothing in it acts and a reader of the page skips it, but the buttons the
 * sidebar needs: the one that opens it below the dashboard's desktop width,
 * and the one that folds it to its rail above, and the buttons the spec's
 * `topBar.actions` add. Its right side draws, in the header's order: the
 * header actions the installed modules register, as inert icons (their
 * `onSelect` is module code that would act on the frame), except those of a
 * module the mockup lacks (`navigation.absentModules`); then the spec's
 * actions, which a page action opens its page from and a popover action opens
 * its sketch under; then the quick actions and the bell, inert.
 */
const props = defineProps<{ title: string; navigation: PreviewNavigation }>();

const STAR_ICON = "i-ph-star-light";
const TAIL_ICONS = ["i-ph-lightning-light", "i-ph-bell-light"];
const ICON_UI = { leadingIcon: "size-4.5" };
/** v2: every icon-only toolbar button names itself in a tooltip below it. */
const TOOLTIP_CONTENT = { side: "bottom", sideOffset: 6 } as const;
const POPOVER_UI = { content: "w-80 max-w-[calc(100vw-1rem)]" };
const POPOVER_CONTENT = { align: "end", collisionPadding: 8 } as const;

const { t } = useI18n();
const appConfig = useDmsAppConfig();
const { open, collapsed } = useSidebarState();
const navigationAttribute = { [PREVIEW_NAVIGATION_ATTRIBUTE]: "" };
const { actions: registeredActions } = useHeaderActions();

/** The registered icons in the order `DashboardHeader` draws them: the builder action, then the others. */
const registeredIcons = computed(() => {
  const present = registeredActions.value.filter(
    (action) =>
      !(props.navigation.absentModules ?? []).some((id) =>
        widgetBelongsTo(action, id),
      ),
  );
  return [
    ...present.filter((action) => action.id === BUILDER_ACTION_ID),
    ...present.filter((action) => action.id !== BUILDER_ACTION_ID),
  ].map((action) => ({
    id: action.id,
    icon: action.icon,
    text: action.text,
  }));
});

function actionButton(action: PreviewTopBarAction) {
  return {
    ...navigationAttribute,
    icon: action.icon,
    color: "neutral",
    variant: "ghost",
    class: ["relative size-8 p-0", TOOLBAR_BUTTON_CLASS],
    "aria-label": action.label,
    "data-dms-preview-top-bar-action": action.id,
    ui: ICON_UI,
  } as const;
}

function select(action: PreviewTopBarAction): void {
  if (action.page !== undefined) requestPreviewPage(action.page);
}

const breadcrumb = computed((): BreadcrumbItem[] => [
  { icon: HOME_ICON },
  { label: props.title },
]);
</script>

<template>
  <div data-dms-preview-top-bar>
    <UDashboardNavbar :toggle="false">
      <template #leading>
        <UButton
          v-bind="navigationAttribute"
          class="size-8 p-0 lg:hidden"
          :class="TOOLBAR_BUTTON_CLASS"
          color="neutral"
          variant="ghost"
          :icon="open ? 'i-ph-x' : 'i-ph-list'"
          :aria-label="
            open ? t('header.close_sidebar') : t('header.open_sidebar')
          "
          :ui="ICON_UI"
          @click="open = !open"
        />
        <UButton
          v-bind="navigationAttribute"
          class="hidden size-8 p-0 lg:flex"
          :class="TOOLBAR_BUTTON_CLASS"
          color="neutral"
          variant="ghost"
          :icon="
            collapsed
              ? appConfig.ui.icons.panelOpen
              : appConfig.ui.icons.panelClose
          "
          :aria-label="
            collapsed
              ? t('header.expand_sidebar')
              : t('header.collapse_sidebar')
          "
          :ui="ICON_UI"
          @click="collapsed = !collapsed"
        />
        <span
          aria-hidden="true"
          class="mx-1.5 hidden h-4.5 w-px bg-(--ui-border) lg:block"
        />
      </template>

      <template #title>
        <div class="pointer-events-none flex items-center" aria-hidden="true">
          <UBreadcrumb
            :items="breadcrumb"
            :ui="{ linkLabel: 'first-letter:uppercase' }"
            class="hidden md:block"
          >
            <template #separator>
              <span class="text-dimmed text-xs">/</span>
            </template>
          </UBreadcrumb>
          <UButton
            :icon="STAR_ICON"
            variant="ghost"
            size="sm"
            class="size-7 p-0"
            color="neutral"
            :class="TOOLBAR_BUTTON_CLASS"
            tabindex="-1"
            :ui="{ leadingIcon: 'size-4' }"
          />
        </div>
      </template>

      <template #right>
        <div class="flex items-center gap-1">
          <div
            class="pointer-events-none flex items-center gap-1"
            aria-hidden="true"
          >
            <template v-for="action in registeredIcons" :key="action.id">
              <UButton
                v-if="action.text"
                color="primary"
                variant="outline"
                class="uppercase"
                tabindex="-1"
              >
                {{ action.text }}
              </UButton>
              <UButton
                v-else
                :icon="action.icon"
                variant="ghost"
                color="neutral"
                class="size-8 p-0"
                :class="TOOLBAR_BUTTON_CLASS"
                tabindex="-1"
                :ui="ICON_UI"
              />
            </template>
          </div>

          <template v-for="action in navigation.topBarActions" :key="action.id">
            <UPopover
              v-if="action.popover"
              :ui="POPOVER_UI"
              :content="POPOVER_CONTENT"
            >
              <UTooltip :text="action.label" :content="TOOLTIP_CONTENT">
                <UButton v-bind="actionButton(action)">
                  <PreviewTopBarBadge
                    v-if="action.badge !== undefined"
                    :badge="action.badge"
                  />
                </UButton>
              </UTooltip>
              <template #content>
                <BlockPreviewSketch :sketch="action.popover" />
              </template>
            </UPopover>
            <UTooltip v-else :text="action.label" :content="TOOLTIP_CONTENT">
              <UButton v-bind="actionButton(action)" @click="select(action)">
                <PreviewTopBarBadge
                  v-if="action.badge !== undefined"
                  :badge="action.badge"
                />
              </UButton>
            </UTooltip>
          </template>

          <div
            class="pointer-events-none flex items-center gap-1"
            aria-hidden="true"
          >
            <UButton
              v-for="icon in TAIL_ICONS"
              :key="icon"
              :icon="icon"
              variant="ghost"
              color="neutral"
              class="size-8 p-0"
              :class="TOOLBAR_BUTTON_CLASS"
              tabindex="-1"
              :ui="ICON_UI"
            />
          </div>
        </div>
      </template>
    </UDashboardNavbar>

    <div
      class="border-default border-b-thin pointer-events-none px-3 py-2 sm:px-4 md:hidden"
      aria-hidden="true"
    >
      <UBreadcrumb
        :items="breadcrumb"
        :ui="{ linkLabel: 'first-letter:uppercase' }"
      >
        <template #separator>
          <span class="text-dimmed text-xs">/</span>
        </template>
      </UBreadcrumb>
    </div>
  </div>
</template>
