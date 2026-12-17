<script setup lang="ts">
import { DMS_CARD } from "../../atoms/card";
import { atomTheme } from "../../atoms/themeOverride";
import {
  PREVIEW_NAVIGATION_ATTRIBUTE,
  requestPreviewPage,
} from "../../composables/block-preview/previewNavigation";
import {
  useRegisteredAppWidgets,
  useRegisteredHeaderActions,
  useRegisteredSidebarWidgets,
  type RegisteredChromeEntry,
} from "../../composables/block-preview/registeredSidebarWidgets";
import { useStoreModuleInstaller } from "../../composables/block-preview/storeModuleInstaller";
import type { PreviewStoreModule } from "../../utils/blockPreviewMessages";
import {
  widgetBelongsTo,
  type ModuleWidget,
} from "../../utils/mockupModuleNavigation";

/**
 * The module store a mockup draws when its sidebar's Modules button is
 * picked, as the dashboard's Modules page lists its modules: one card for
 * each module of the mockup, with its icon, its title, its package or
 * "Custom module", its description, the pages it adds, extends or registers
 * (the ones its root holds marked owner only), the settings pages it adds and
 * the sidebar widgets, the header actions and the app widgets the dashboard
 * has registered for it. The pill says whether the project has the module
 * (Installed) or the mockup adds it (To install). A card of a module that has
 * a page the viewer draws opens the first one, a registered page read-only
 * included. A catalog module the project does not run shows the command that
 * adds it. When the store can add it, an Install button installs it as the
 * Modules page does, and the frame reloads once the frontend serves it;
 * otherwise the card says what is left to do by hand. A custom module has no
 * command, so its card offers no install.
 */
const props = defineProps<{ modules: readonly PreviewStoreModule[] }>();

const { t } = useI18n();
const { processI18n } = useTranslation();
const sidebarWidgets = useRegisteredSidebarWidgets();
const headerActions = useRegisteredHeaderActions();
const appWidgets = useRegisteredAppWidgets();
const cardUi = atomTheme("card", DMS_CARD);
const installer = useStoreModuleInstaller();

const MODULES_ROOT = "/modules";
const navigationAttribute = { [PREVIEW_NAVIGATION_ATTRIBUTE]: "" };

function open(module: PreviewStoreModule): void {
  const first = module.pages[0];
  if (first) requestPreviewPage(first.id);
}

function canOpen(module: PreviewStoreModule): boolean {
  return module.pages.length > 0;
}

/** The name a widget goes by on its module's card: its id without the module's prefix. */
function widgetName(id: string): string {
  return id.slice(id.indexOf(":") + 1).replaceAll("-", " ");
}

/** What the dashboard registered for an installed module: the entries scoped to it, and the ones whose id it prefixes. */
function registeredOf<Entry extends ModuleWidget>(
  entries: readonly Entry[],
  module: PreviewStoreModule,
): Entry[] {
  if (module.package === undefined || !module.installed) return [];
  return entries.filter((entry) => widgetBelongsTo(entry, module.id));
}

function widgetsOf(module: PreviewStoreModule): string[] {
  return registeredOf(sidebarWidgets.value, module).map((widget) =>
    widgetName(widget.id),
  );
}

/** The sections of a card that list what a module registered in the dock and the header, each an icon and a label. */
function chromeOf(module: PreviewStoreModule): Array<{
  key: string;
  title: string;
  entries: RegisteredChromeEntry[];
}> {
  return [
    {
      key: "header-actions",
      title: t("dms.mockup.store_header_actions"),
      entries: registeredOf(headerActions.value, module),
    },
    {
      key: "app-widgets",
      title: t("dms.mockup.store_app_widgets"),
      entries: registeredOf(appWidgets.value, module),
    },
  ].filter((section) => section.entries.length > 0);
}
</script>

<template>
  <section data-dms-mockup-store v-bind="navigationAttribute">
    <p
      v-if="props.modules.length === 0"
      class="text-muted py-8 text-center text-sm"
      data-dms-mockup-store-empty
    >
      {{ t("dms.mockup.store_empty") }}
    </p>
    <div v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="list">
      <div
        v-for="module in props.modules"
        :key="module.id"
        role="listitem"
        :class="
          cardUi({ interactive: canOpen(module) }).root({
            class: 'relative flex min-h-57 flex-col gap-3 p-4 text-start',
          })
        "
        :data-dms-mockup-store-module="module.id"
        :data-dms-mockup-store-installed="module.installed ? 'true' : 'false'"
      >
        <DmsRowButton
          v-if="canOpen(module)"
          class="absolute inset-0 z-10 rounded-[inherit] hover:bg-transparent"
          :aria-label="processI18n(module.title)"
          data-dms-mockup-store-open
          @click="open(module)"
        />
        <div class="flex items-start justify-between gap-2.5">
          <DmsIconWell :icon="module.icon" />
          <DmsStatusPill
            :tone="module.installed ? 'neutral' : 'warning'"
            size="sm"
            uppercase
            :label="
              module.installed
                ? t('dms.mockup.store_installed')
                : t('dms.mockup.store_to_install')
            "
          />
        </div>
        <div class="min-w-0">
          <div
            class="text-highlighted truncate text-lg font-semibold tracking-tight"
          >
            {{ processI18n(module.title) }}
          </div>
          <div class="text-dimmed text-2xs font-label truncate">
            {{ module.package ?? t("dms.mockup.store_custom_module") }}
          </div>
        </div>
        <p
          v-if="module.description"
          class="text-muted -mt-1.5 line-clamp-2 text-sm leading-normal"
        >
          {{ processI18n(module.description) }}
        </p>
        <div
          v-if="module.command !== undefined"
          class="relative z-20 space-y-2"
          data-dms-mockup-store-install
        >
          <div class="text-dimmed text-2xs">
            {{ t("dms.mockup.store_install_command") }}
          </div>
          <code
            class="bg-elevated text-default block overflow-x-auto rounded-md px-2 py-1.5 font-mono text-xs whitespace-nowrap"
            data-dms-mockup-store-command
          >
            {{ module.command }}
          </code>
          <p
            v-if="module.manual"
            class="text-muted text-xs"
            data-dms-mockup-store-manual
          >
            {{ t("dms.mockup.store_install_manual", { steps: module.manual }) }}
          </p>
          <template v-else-if="installer">
            <UButton
              size="xs"
              color="primary"
              icon="i-ph-download-simple"
              :loading="installer.installing.value === module.id"
              :disabled="installer.installing.value !== undefined"
              data-dms-mockup-store-install-button
              @click="installer.install(module.id)"
            >
              {{
                installer.installing.value === module.id
                  ? t("dms.mockup.store_installing")
                  : t("dms.mockup.store_install")
              }}
            </UButton>
            <p
              v-if="installer.errorOf(module.id)"
              class="text-error text-xs"
              role="alert"
              data-dms-mockup-store-install-error
            >
              {{ installer.errorOf(module.id) }}
            </p>
          </template>
        </div>
        <div class="space-y-1" data-dms-mockup-store-pages>
          <div
            class="text-dimmed text-2xs font-semibold tracking-wide uppercase"
          >
            {{ t("dms.mockup.store_pages") }}
          </div>
          <p v-if="module.pages.length === 0" class="text-muted text-xs">
            {{ t("dms.mockup.store_no_pages") }}
          </p>
          <ul v-else class="space-y-0.5">
            <li
              v-for="page in module.pages"
              :key="page.id"
              class="flex items-center gap-1.5 text-sm"
              :data-dms-mockup-store-page="page.id"
            >
              <UIcon
                :name="page.icon ?? 'i-ph-file-light'"
                class="text-dimmed size-3.5 shrink-0"
              />
              <span class="text-default min-w-0 truncate">
                {{ processI18n(page.label) }}
              </span>
              <span
                v-if="page.ownerOnly"
                class="text-dimmed text-2xs ms-auto inline-flex shrink-0 items-center gap-1"
                :title="`${MODULES_ROOT}/${module.id}`"
                data-dms-mockup-store-owner-only
              >
                <UIcon name="i-ph-lock-simple" class="size-3" />
                {{ t("dms.mockup.store_owner_only") }}
              </span>
            </li>
          </ul>
        </div>
        <div
          v-if="module.settings.length > 0"
          class="space-y-1"
          data-dms-mockup-store-settings
        >
          <div
            class="text-dimmed text-2xs font-semibold tracking-wide uppercase"
          >
            {{ t("dms.mockup.store_settings") }}
          </div>
          <ul class="space-y-0.5">
            <li
              v-for="setting in module.settings"
              :key="setting.title"
              class="text-default flex items-center gap-1.5 text-sm"
            >
              <UIcon
                :name="setting.icon ?? 'i-ph-gear-six'"
                class="text-dimmed size-3.5 shrink-0"
              />
              <span class="truncate">{{ processI18n(setting.title) }}</span>
            </li>
          </ul>
        </div>
        <div
          v-if="widgetsOf(module).length > 0"
          class="space-y-1"
          data-dms-mockup-store-widgets
        >
          <div
            class="text-dimmed text-2xs font-semibold tracking-wide uppercase"
          >
            {{ t("dms.mockup.store_widgets") }}
          </div>
          <ul class="space-y-0.5">
            <li
              v-for="widget in widgetsOf(module)"
              :key="widget"
              class="text-default truncate text-sm capitalize"
            >
              {{ widget }}
            </li>
          </ul>
        </div>
        <div
          v-for="section in chromeOf(module)"
          :key="section.key"
          class="space-y-1"
          :data-dms-mockup-store-section="section.key"
        >
          <div
            class="text-dimmed text-2xs font-semibold tracking-wide uppercase"
          >
            {{ section.title }}
          </div>
          <ul class="space-y-0.5">
            <li
              v-for="entry in section.entries"
              :key="entry.id"
              class="text-default flex items-center gap-1.5 text-sm"
            >
              <UIcon :name="entry.icon" class="text-dimmed size-3.5 shrink-0" />
              <span class="truncate">{{ processI18n(entry.label) }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>
