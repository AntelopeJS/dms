<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from "vue";
import DmsRowHeader from "#dms-ui/app/build/components/containers/row/RowHeader.vue";
import DmsRowNotFound from "#dms-ui/app/build/components/containers/row/RowNotFound.vue";
import {
  listenRowPanelClose,
  listenRowSteps,
  trackRowNavigation,
} from "#dms-ui/app/build/composables/actions/rowNavigation";
import {
  closeRowSidePanel,
  leaveRowSidePanel,
  useRowSidePanelContent,
} from "../../composables/layout/rowSidePanel";

const { t } = useI18n();
const content = useRowSidePanelContent();

/**
 * The row's position among the rows the table shows. It follows the table: a
 * refresh or live rows that move it update it, and a row past the rows loaded
 * (a deep link) is located in the table's whole result.
 */
const navigation = shallowRef<RowNavigation>();
let stopNavigation: (() => void) | undefined;
watch(
  content,
  (current) => {
    stopNavigation?.();
    stopNavigation = undefined;
    navigation.value = undefined;
    if (!current?.row || !current.source) return;
    stopNavigation = trackRowNavigation(
      current.source,
      current.row,
      current.showRow,
      (next) => {
        navigation.value = next;
      },
    );
  },

  { immediate: true, flush: "sync" },
);

const componentProps = computed(() => ({
  ...content.value?.componentOptions,
  rowData: content.value?.row,
  navigation: navigation.value,
}));

const heading = computed(() => content.value?.rowTitle || content.value?.title);

const close = () => leaveRowSidePanel(() => closeRowSidePanel());

let stopKeys: Array<() => void> = [];

onMounted(() => {
  stopKeys = [
    listenRowSteps(() => navigation.value, 0),
    listenRowPanelClose(close),
  ];
});

onBeforeUnmount(() => {
  stopKeys.forEach((stop) => stop());
  stopNavigation?.();
  closeRowSidePanel();
});
</script>

<template>
  <div v-if="content" data-dms-row-side-panel class="flex min-h-0 flex-col">
    <header
      class="border-default border-b-thin flex shrink-0 items-start gap-2 py-3 ps-4 pe-3"
    >
      <DmsRowHeader
        part="dms-row-side-panel"
        :heading="heading"
        :position-label="content.positionLabel"
        :navigation="navigation"
      >
        <UButton
          data-dms-row-side-panel-close
          icon="i-ph-x"
          color="neutral"
          variant="ghost"
          size="sm"
          square
          :aria-label="t('side_panel.close')"
          @click="close"
        />
      </DmsRowHeader>
    </header>
    <div class="min-h-0 flex-1 overflow-y-auto p-4">
      <DmsRowNotFound
        v-if="content.notFound"
        data-dms-row-side-panel-not-found
        :title="content.notFound.title"
        :description="content.notFound.description"
        @close="close"
      />
      <Suspense v-else>
        <component
          :is="content.component"
          :key="content.rowKey"
          v-bind="componentProps"
        />
      </Suspense>
    </div>
  </div>
</template>
