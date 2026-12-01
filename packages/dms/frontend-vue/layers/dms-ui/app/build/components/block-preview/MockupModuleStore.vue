<script setup lang="ts">
import { requestPreviewPage } from "../../composables/block-preview/previewNavigation";
import type { PreviewStoreModule } from "../../utils/blockPreviewMessages";

/**
 * The module store a mockup draws when its sidebar's Modules button is
 * picked, as the dashboard's Modules page lists its installed modules: one
 * card for each module the mockup installs, with its icon, its title, its
 * package or "Custom module", its description, the pages it adds or extends
 * (the ones its root holds marked owner only), the settings pages and the
 * sidebar widgets it brings. A card of a module that has pages opens the
 * first one; one without is only drawn. Nothing here installs or removes a
 * module.
 */
const props = defineProps<{ modules: readonly PreviewStoreModule[] }>();

const { t } = useI18n();

const MODULES_ROOT = "/modules";

function open(module: PreviewStoreModule): void {
  const first = module.pages[0];
  if (first) requestPreviewPage(first.id);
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
        :class="module.pages.length > 0 ? 'dms-card--interactive' : ''"
        :data-dms-mockup-store-module="module.id"
      >
        <button
          v-if="module.pages.length > 0"
          type="button"
          class="focus-visible:outline-primary absolute inset-0 z-10 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2"
          :aria-label="module.title"
          data-dms-mockup-store-open
          @click="open(module)"
        />
        <div class="flex items-start justify-between gap-2.5">
          <DmsIconWell :icon="module.icon" />
          <DmsStatusPill
            tone="neutral"
            size="sm"
            uppercase
            :label="
              module.package
                ? t('dms.mockup.store_catalog')
                : t('dms.mockup.store_custom')
            "
          />
        </div>
        <div class="min-w-0">
          <div
            class="text-highlighted truncate text-lg font-[650] tracking-[-0.02em]"
          >
            {{ module.title }}
          </div>
          <div class="text-dimmed truncate font-mono text-[11px]">
            {{ module.package ?? t("dms.mockup.store_custom_module") }}
          </div>
        </div>
        <p
          v-if="module.description"
          class="text-muted -mt-1.5 line-clamp-2 text-sm leading-[1.45]"
        >
          {{ module.description }}
        </p>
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
                {{ page.label }}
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
                :name="setting.icon"
                class="text-dimmed size-3.5 shrink-0"
              />
              <span class="truncate">{{ setting.title }}</span>
            </li>
          </ul>
        </div>
        <div
          v-if="module.widgets.length > 0"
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
              v-for="widget in module.widgets"
              :key="widget"
              class="text-default truncate text-sm capitalize"
            >
              {{ widget }}
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>
</template>
