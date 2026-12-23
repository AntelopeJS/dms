<script setup lang="ts">
import { computed } from "vue";
import {
  pageLayoutType,
  type PageLayoutField,
} from "../../utils/previewPageLayout";

/**
 * The layout a page is drawn in, named as the spec names it, quiet beside the
 * page's title wherever the viewer labels a page for the reviewer: `default`
 * when the page names none. The drawn page never shows it.
 */
const props = defineProps<{
  /** The page's `layout`, as the spec writes it or the viewer's state holds it. */
  layout?: PageLayoutField;
}>();

const { t } = useI18n();
const type = computed(() => pageLayoutType(props.layout));
</script>

<template>
  <span
    v-if="type"
    class="text-dimmed min-w-0 shrink-[100000] truncate text-xs font-normal"
    :data-dms-mockup-page-layout="type"
  >
    {{ t("dms.mockup.page_layout", { type }) }}
  </span>
</template>
