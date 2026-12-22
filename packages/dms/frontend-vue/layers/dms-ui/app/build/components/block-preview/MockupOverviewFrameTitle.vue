<script setup lang="ts">
import { computed } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import type { MockupBuiltRelation } from "../../utils/mockupBuilt";
import MockupBuiltBadge from "./MockupBuiltBadge.vue";
import MockupPageLayoutLabel from "./MockupPageLayoutLabel.vue";

/**
 * The title row over a frame of the Overview: the page's icon, the page it is
 * a sub-page of, its title and layout, the page it extends, whether it
 * differs from its built page, whether the sidebar hides it, how many
 * comments on it are open, and whether the image the frame shows is out of
 * date.
 */
const props = defineProps<{
  page?: MockupPageState;
  icon?: string;
  /** The title of the page `page` is a sub-page of, named first. */
  parentTitle?: string;
  /** The open comments on the page; none shows no count. */
  openComments?: number;
  /** How the page stands against the built page it copies or extends. */
  built?: MockupBuiltRelation;
  /** Whether the frame shows an image of the page drawn before a change, until it is captured again. */
  isStale?: boolean;
}>();

const { t } = useI18n();

const extendedTarget = computed(() =>
  props.page?.place?.kind === "extension" ? props.page.place.target : undefined,
);
</script>

<template>
  <div class="flex items-center gap-2 overflow-hidden pb-2 text-sm">
    <UIcon
      v-if="icon"
      :name="icon"
      class="text-muted size-3.5 shrink-0"
      data-dms-mockup-overview-title-icon
    />
    <span
      v-if="parentTitle"
      class="text-dimmed min-w-0 shrink-[100000] truncate"
      data-dms-mockup-overview-parent
    >
      {{ parentTitle }} ›
    </span>
    <span
      class="text-muted truncate font-medium"
      data-dms-mockup-overview-title
    >
      {{ page?.title }}
    </span>
    <MockupPageLayoutLabel :layout="page?.layout" />
    <code
      v-if="extendedTarget"
      class="text-dimmed text-2xs min-w-0 shrink-[100000] truncate"
      data-dms-mockup-overview-target
    >
      {{ t("dms.mockup.overview_extends", { target: extendedTarget }) }}
    </code>
    <MockupBuiltBadge :relation="built" class="pointer-events-auto" />
    <UIcon
      v-if="page?.menu === false"
      name="i-ph-eye-slash"
      class="text-dimmed size-3.5 shrink-0"
      :aria-label="t('dms.mockup.page_hidden')"
      data-dms-mockup-overview-hidden
    />
    <span
      v-if="openComments"
      class="bg-primary text-inverted text-3xs rounded-pill flex shrink-0 items-center gap-1 px-1.5 py-px font-semibold"
      :aria-label="
        t('dms.mockup.open_comments', { count: openComments }, openComments)
      "
      :data-dms-mockup-overview-count="page?.id"
    >
      <UIcon name="i-ph-chat-circle-dots-fill" class="size-3" />
      {{ openComments }}
    </span>
    <span
      v-if="isStale"
      class="bg-elevated text-muted text-3xs rounded-pill flex shrink-0 items-center gap-1 px-1.5 py-px font-semibold"
      :data-dms-mockup-overview-stale="page?.id"
    >
      <UIcon name="i-ph-arrows-clockwise" class="size-3" />
      {{ t("dms.mockup.overview_stale") }}
    </span>
  </div>
</template>
