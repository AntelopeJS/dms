<script setup lang="ts">
import { computed, useSlots } from "vue";
import { useStudioReturn } from "../../composables/layout/studioReturn";
import { STUDIO_PATH } from "../../utils/studioPath";

/**
 * The header every page of the Studio draws. On the left, "App", which leads
 * to the page the user entered the Studio from, else the app's home, then the
 * AntelopeJS icon and name with the Studio's badge, and the path to the place
 * on screen: Mockups, followed by the `crumb` slot. A page without that slot
 * is the list itself, so its Mockups is no link. The `tools` slot follows the
 * path, the `center` slot sits in the middle and the `actions` slot on the
 * right. A long path moves the center aside before it shortens its names; beside
 * `hasWideActions` it does so from 1536 px, and shortens them at once below. It
 * leaves the center and the actions the width they take at most in any language,
 * so a longer label there needs a smaller path limit.
 * Under that width the name AntelopeJS also gives its room to a path of several
 * places, and under 1024 px the center takes a row of its own. The badge is
 * capitalised by CSS, so a screen reader reads a word.
 */
const props = defineProps<{ hasWideActions?: boolean }>();

const PATH_LIMIT = "min-w-0 flex-1 lg:max-w-[calc(100vw-33rem)] lg:min-w-auto";
const PATH_LIMIT_BESIDE_WIDE_ACTIONS =
  "min-w-0 flex-1 2xl:max-w-[calc(100vw-54rem)] 2xl:min-w-auto";

const slots = useSlots();
const layout = computed(() => {
  if (!slots.center) return { header: "flex", path: "min-w-0" };
  return props.hasWideActions
    ? {
        header:
          "flex flex-wrap lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] 2xl:grid-cols-[1fr_auto_1fr]",
        path: PATH_LIMIT_BESIDE_WIDE_ACTIONS,
      }
    : {
        header: "flex flex-wrap lg:grid lg:grid-cols-[1fr_auto_1fr]",
        path: PATH_LIMIT,
      };
});
const { t } = useI18n();
const returnTo = useStudioReturn();
const ICON = "/images/antelope-logo/icon.svg";
</script>

<template>
  <header
    class="border-default bg-default border-b-thin items-center gap-2 px-3 py-2"
    :class="layout.header"
  >
    <div class="flex items-center gap-2" :class="layout.path">
      <UTooltip :text="t('dms.mockup.studio.app_hint')">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-arrow-left"
          class="shrink-0"
          :to="returnTo"
          data-dms-studio-app
        >
          {{ t("dms.mockup.studio.app") }}
        </UButton>
      </UTooltip>
      <USeparator orientation="vertical" class="h-5" />
      <div class="flex shrink-0 items-center gap-2" data-dms-studio-brand>
        <img
          :src="ICON"
          alt=""
          class="size-5 max-w-none"
          data-dms-studio-icon
        />
        <span
          class="text-highlighted text-sm font-bold"
          :class="{ 'hidden 2xl:inline': $slots.crumb }"
        >
          AntelopeJS
        </span>
        <UBadge
          color="primary"
          variant="subtle"
          size="sm"
          class="tracking-widest uppercase"
          data-dms-studio-wordmark
        >
          {{ t("dms.mockup.studio.name") }}
        </UBadge>
      </div>
      <nav
        class="flex min-w-0 items-center gap-0.5 whitespace-nowrap"
        :aria-label="t('dms.a11y.breadcrumb')"
        data-dms-studio-path
      >
        <template v-if="$slots.crumb">
          <UTooltip :text="t('dms.mockup.studio.mockups_hint')">
            <UButton
              size="sm"
              color="neutral"
              variant="ghost"
              class="shrink-0 px-1.5"
              :to="STUDIO_PATH"
              data-dms-studio-crumb-mockups
            >
              {{ t("dms.mockup.studio.mockups") }}
            </UButton>
          </UTooltip>
          <span class="text-dimmed" aria-hidden="true">/</span>
          <slot name="crumb" />
        </template>
        <span
          v-else
          class="text-highlighted text-sm font-semibold"
          aria-current="page"
          data-dms-studio-crumb-mockups
        >
          {{ t("dms.mockup.studio.mockups") }}
        </span>
      </nav>
      <slot name="tools" />
    </div>
    <div
      v-if="$slots.center"
      class="order-last flex basis-full justify-center lg:order-none"
    >
      <slot name="center" />
    </div>
    <div class="flex items-center justify-end gap-2 whitespace-nowrap">
      <slot name="actions" />
    </div>
  </header>
</template>
