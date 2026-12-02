<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import type { StoreListing } from "#dms-core/app/types/module-store";
import { requestPreviewPage } from "../../composables/block-preview/previewNavigation";
import { useRegisteredSidebarWidgets } from "../../composables/block-preview/registeredSidebarWidgets";
import type { PreviewStoreModule } from "../../utils/blockPreviewMessages";
import { widgetBelongsTo } from "../../utils/mockupModuleNavigation";

/**
 * The module store a mockup draws when its sidebar's Modules button is
 * picked, as the dashboard's Modules page lists its modules: one card for
 * each module the mockup lists, with its icon, its title, its package or
 * "Custom module", its description, the pages it adds, extends or registers
 * (the ones its root holds marked owner only), the settings pages it adds and
 * the sidebar widgets the dashboard has registered for it. A card of a module
 * that has a page the mockup draws opens the first one. A catalog module the
 * project does not run says so, shows the command that adds it and offers an
 * Install button: after a confirmation it starts the install the Modules page
 * starts, and the mockup is read again once the module loads.
 */
const props = defineProps<{ modules: readonly PreviewStoreModule[] }>();

const { t } = useI18n();
const { processI18n } = useTranslation();
const sidebarWidgets = useRegisteredSidebarWidgets();
const { $authFetch } = useAuthFetch();
const errorPresenter = useApiErrorPresenter();

const MODULES_ROOT = "/modules";
const ENDPOINT_INSTALL = "/dms/store/install";
const ENDPOINT_LISTING = "/dms/store/listing";
const FOLLOW_INTERVAL_MS = 1000;
const MAX_FOLLOWS = 600;

const confirming = ref<PreviewStoreModule>();
const installing = ref<string>();
const failure = ref<{ id: string; message: string }>();

const isConfirmOpen = computed({
  get: () => confirming.value !== undefined,
  set: (open: boolean) => {
    if (!open) confirming.value = undefined;
  },
});

function open(module: PreviewStoreModule): void {
  const first = module.pages.find((page) => page.registered !== true);
  if (first) requestPreviewPage(first.id);
}

function canOpen(module: PreviewStoreModule): boolean {
  return module.pages.some((page) => page.registered !== true);
}

/** The name a widget goes by on its module's card: its id without the module's prefix. */
function widgetName(id: string): string {
  return id.slice(id.indexOf(":") + 1).replaceAll("-", " ");
}

/** The sidebar widgets registered for an installed module: ones scoped to it, and ones whose id it prefixes. */
function widgetsOf(module: PreviewStoreModule): string[] {
  if (module.package === undefined || !module.installed) return [];
  return sidebarWidgets.value
    .filter((widget) => widgetBelongsTo(widget, module.id))
    .map((widget) => widgetName(widget.id));
}

/** Aborted when the card unmounts: the polling of an install stops with it. */
const unmounted = new AbortController();
onBeforeUnmount(() => unmounted.abort());

function pause(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, FOLLOW_INTERVAL_MS);
    unmounted.signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/** Reads the store's listing until its operation is over or the card goes, and answers the error it ended with. */
async function follow(id: string): Promise<string | undefined> {
  for (
    let read = 0;
    read < MAX_FOLLOWS && !unmounted.signal.aborted;
    read += 1
  ) {
    const listing = await $authFetch<StoreListing>(ENDPOINT_LISTING);
    if (!listing.busy) {
      return listing.modules.find((entry) => entry.id === id)?.error;
    }
    await pause();
  }
  return undefined;
}

async function install(module: PreviewStoreModule): Promise<void> {
  confirming.value = undefined;
  installing.value = module.id;
  failure.value = undefined;
  try {
    await $authFetch<StoreListing>(ENDPOINT_INSTALL, {
      method: "POST",
      body: { id: module.id },
    });
    const error = await follow(module.id);
    if (error !== undefined) failure.value = { id: module.id, message: error };
  } catch (error) {
    const notice = errorPresenter.resolveError(error, {
      fallbackKey: "dms.mockup.store_install_failed",
    });
    failure.value = {
      id: module.id,
      message: notice?.message ?? t("dms.mockup.store_install_failed"),
    };
  } finally {
    installing.value = undefined;
  }
}
</script>

<template>
  <section data-dms-mockup-store>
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
        class="dms-card relative flex min-h-[228px] flex-col gap-3 p-4 text-start"
        :class="canOpen(module) ? 'dms-card--interactive' : ''"
        :data-dms-mockup-store-module="module.id"
        :data-dms-mockup-store-installed="module.installed ? 'true' : 'false'"
      >
        <button
          v-if="canOpen(module)"
          type="button"
          class="focus-visible:outline-primary absolute inset-0 z-10 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2"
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
              !module.installed
                ? t('dms.mockup.store_not_installed')
                : module.package
                  ? t('dms.mockup.store_catalog')
                  : t('dms.mockup.store_custom')
            "
          />
        </div>
        <div class="min-w-0">
          <div
            class="text-highlighted truncate text-lg font-[650] tracking-[-0.02em]"
          >
            {{ processI18n(module.title) }}
          </div>
          <div class="text-dimmed truncate font-mono text-[11px]">
            {{ module.package ?? t("dms.mockup.store_custom_module") }}
          </div>
        </div>
        <p
          v-if="module.description"
          class="text-muted -mt-1.5 line-clamp-2 text-sm leading-[1.45]"
        >
          {{ processI18n(module.description) }}
        </p>
        <div
          v-if="!module.installed"
          class="relative z-20 space-y-2"
          data-dms-mockup-store-install
        >
          <div class="text-dimmed text-[11px]">
            {{ t("dms.mockup.store_install_command") }}
          </div>
          <code
            class="bg-elevated text-default block overflow-x-auto rounded-md px-2 py-1.5 font-mono text-[11.5px] whitespace-nowrap"
            data-dms-mockup-store-command
          >
            {{ module.command }}
          </code>
          <UButton
            size="xs"
            color="primary"
            icon="i-ph-download-simple"
            :loading="installing === module.id"
            :disabled="installing !== undefined"
            data-dms-mockup-store-install-button
            @click="confirming = module"
          >
            {{
              installing === module.id
                ? t("dms.mockup.store_installing")
                : t("dms.mockup.store_install")
            }}
          </UButton>
          <p
            v-if="failure?.id === module.id"
            class="text-error text-xs"
            role="alert"
            data-dms-mockup-store-install-error
          >
            {{ failure.message }}
          </p>
        </div>
        <div class="space-y-1" data-dms-mockup-store-pages>
          <div
            class="text-dimmed text-[11px] font-semibold tracking-wide uppercase"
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
                class="text-dimmed ms-auto inline-flex shrink-0 items-center gap-1 text-[11px]"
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
            class="text-dimmed text-[11px] font-semibold tracking-wide uppercase"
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
            class="text-dimmed text-[11px] font-semibold tracking-wide uppercase"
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
      </div>
    </div>
    <UModal
      v-model:open="isConfirmOpen"
      :title="
        t('dms.mockup.store_install_title', {
          name: confirming ? processI18n(confirming.title) : '',
        })
      "
    >
      <template #body>
        <p class="text-default text-sm" data-dms-mockup-store-install-body>
          {{
            t("dms.mockup.store_install_body", {
              package: confirming?.package ?? "",
            })
          }}
        </p>
      </template>
      <template #footer>
        <UButton
          color="neutral"
          variant="ghost"
          data-dms-mockup-store-install-cancel
          @click="confirming = undefined"
        >
          {{ t("dms.mockup.store_install_cancel") }}
        </UButton>
        <UButton
          color="primary"
          data-dms-mockup-store-install-confirm
          @click="confirming && install(confirming)"
        >
          {{ t("dms.mockup.store_install") }}
        </UButton>
      </template>
    </UModal>
  </section>
</template>
