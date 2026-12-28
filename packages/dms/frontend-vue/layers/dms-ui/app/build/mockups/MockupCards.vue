<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue";
import type { TableViewDisplayContext } from "../../composables/table-view/types";
import DmsTableEmpty from "../components/table/TableEmpty.vue";
import DmsTablePagination from "../components/table/TablePagination.vue";
import { useMockupBuiltSync } from "../composables/block-preview/useMockupBuiltSync";
import { parseMockupSummary, type MockupSummary } from "../utils/mockup";
import { mockupViewerPath, STUDIO_NEW_PATH } from "../utils/mockupLinks";
import { currentSketchScheme } from "../utils/sketch";
import MockupCard from "./MockupCard.vue";
import MockupCardCapture from "./MockupCardCapture.vue";
import {
  deleteMockup,
  duplicateMockup,
  type MockupRenameRequest,
  releaseVanishedMockupCaptures,
  renameMockup,
} from "./manage";
import MockupOwnAgentLine from "./MockupOwnAgentLine.vue";
import MockupOwnAgentModal from "./MockupOwnAgentModal.vue";
import MockupRenameModal from "./MockupRenameModal.vue";
import { useMockupCardRedraws } from "./useMockupCardRedraws";

/**
 * The display of the Mockups page: a "New mockup" card first, then one card
 * per mockup. A card opens the mockup's viewer and has a menu to rename, copy
 * or delete it. The new mockup card goes to the New mockup page. A line under the New mockup button opens the own-agent
 * panel, which lists the prompts to copy into a coding agent of the
 * developer's own. Once mounted, it releases the Overview's captures of every
 * mockup the full list no longer names, and redraws the image of each card
 * that is out of date for the dashboard's scheme and language, two at a time,
 * each in a hidden frame of the app, which a card shows dimmed under an
 * Updating pill meanwhile.
 */
const props = defineProps<{ context: TableViewDisplayContext }>();

const SKELETON_COUNT = 6;

const { t, locale } = useI18n();
const { $authFetch } = useAuthFetch();
const { presentError } = useApiErrorPresenter();
const { confirm } = useConfirm();
const toast = useToast();
const router = useDmsRouter();

const builtSync = useMockupBuiltSync();
/** The mockup whose page `builtSync` syncs: another one may have a page of the same id. */
const resyncingMockup = ref<string>();
const renaming = shallowRef<MockupSummary>();
const isRenaming = ref(false);
const isAgentOpen = ref(false);

const mockups = computed(() =>
  props.context.items.flatMap((row) => parseMockupSummary(row) ?? []),
);

const isMounted = ref(false);
const scheme = computed(() =>
  isMounted.value ? currentSketchScheme() : "light",
);
const redraws = useMockupCardRedraws({
  mockups,
  scheme,
  locale,
  refresh: () => props.context.refresh(),
});

onMounted(() => {
  isMounted.value = true;
  return releaseVanishedMockupCaptures($authFetch);
});

function labelOf(mockup: MockupSummary): string {
  return mockup.title || mockup.name;
}

function newMockup(): void {
  void router.push(STUDIO_NEW_PATH);
}

function open(mockup: MockupSummary): void {
  void router.push(mockupViewerPath(mockup.name));
}

async function resync(
  mockup: string,
  page: MockupSummary["relatedPages"][number],
): Promise<void> {
  if (builtSync.syncing.value !== undefined) return;
  resyncingMockup.value = mockup;
  const url = await builtSync.sync(mockup, page);
  if (url !== undefined) await router.push(url);
}

async function rename(change: MockupRenameRequest): Promise<void> {
  const target = renaming.value;
  if (!target) return;
  isRenaming.value = true;
  try {
    await renameMockup($authFetch, target.name, change);
    if (renaming.value === target) renaming.value = undefined;
    await props.context.refresh();
  } catch (error) {
    presentError(error, { fallbackKey: "dms.mockup.rename_failed" });
  } finally {
    isRenaming.value = false;
  }
}

async function duplicate(mockup: MockupSummary): Promise<void> {
  try {
    const name = await duplicateMockup($authFetch, mockup.name);
    toast.add({
      color: "success",
      title: t("dms.mockup.duplicated", { name }),
    });
    await props.context.refresh();
  } catch (error) {
    presentError(error, { fallbackKey: "dms.mockup.duplicate_failed" });
  }
}

async function remove(mockup: MockupSummary): Promise<void> {
  const isConfirmed = await confirm({
    title: t("dms.mockup.delete_title", { name: labelOf(mockup) }),
    description: t("dms.mockup.delete_description"),
    icon: "i-lucide-trash-2",
    color: "error",
    confirmIcon: "i-lucide-trash-2",
    confirmLabel: t("dms.mockup.remove"),
    cancelLabel: t("dms.mockup.cancel"),
    initialFocus: "cancel",
    onConfirm: () => deleteMockup($authFetch, mockup.name),
  });
  if (isConfirmed) await props.context.refresh();
}
</script>

<template>
  <div>
    <ul
      v-if="context.firstPageLoading"
      class="grid grid-cols-[repeat(auto-fill,minmax(272px,1fr))] gap-4 p-4"
      aria-hidden="true"
    >
      <DmsCardPanel
        v-for="index in SKELETON_COUNT"
        :key="index"
        as="li"
        :padded="false"
        class="flex flex-col overflow-hidden"
      >
        <USkeleton class="h-43 rounded-none" />
        <div
          class="border-default border-t-thin flex flex-1 flex-col gap-1.5 px-3.5 pt-3 pb-3"
        >
          <USkeleton class="h-6 w-2/3" />
          <USkeleton class="h-4.25 w-1/2" />
          <div class="border-default border-t-thin mt-auto pt-2">
            <USkeleton class="h-4.25 w-1/3" />
          </div>
        </div>
      </DmsCardPanel>
    </ul>

    <div
      v-else-if="!mockups.length"
      class="flex flex-col items-center gap-4 p-4"
    >
      <DmsTableEmpty :can-add-row="false" />
      <UButton
        icon="i-lucide-plus"
        size="md"
        data-dms-mockup-new
        @click="newMockup"
      >
        {{ t("dms.mockup.new_title") }}
      </UButton>
      <MockupOwnAgentLine @open="isAgentOpen = true" />
    </div>

    <ul
      v-else
      class="grid grid-cols-[repeat(auto-fill,minmax(272px,1fr))] gap-4 p-4"
      data-dms-mockup-cards
    >
      <li class="flex flex-col gap-2">
        <DmsRowButton
          class="border-accented text-muted hover:border-primary hover:text-highlighted min-h-70 flex-1 flex-col justify-center rounded-[var(--dms-radius-card)] border-(length:--dms-card-border-width) border-dashed p-6 text-center hover:bg-transparent"
          data-dms-mockup-new
          @click="newMockup"
        >
          <span
            class="bg-elevated ring-default rounded-pill grid size-10 place-items-center ring"
          >
            <UIcon name="i-lucide-plus" class="size-5" />
          </span>
          <span class="space-y-1">
            <span class="text-highlighted block text-sm font-semibold">
              {{ t("dms.mockup.new_title") }}
            </span>
            <span class="block max-w-[28ch] text-xs">
              {{ t("dms.mockup.new_hint") }}
            </span>
          </span>
        </DmsRowButton>
        <MockupOwnAgentLine @open="isAgentOpen = true" />
      </li>
      <MockupCard
        v-for="mockup in mockups"
        :key="mockup.name"
        :mockup="mockup"
        :scheme="scheme"
        :image-state="redraws.stateOf(mockup)"
        :resyncing="
          resyncingMockup === mockup.name ? builtSync.syncing.value : undefined
        "
        :is-sync-busy="builtSync.syncing.value !== undefined"
        @open="open(mockup)"
        @rename="renaming = mockup"
        @duplicate="duplicate(mockup)"
        @delete="remove(mockup)"
        @resync="(page) => resync(mockup.name, page)"
      />
    </ul>

    <div
      v-if="redraws.running.value.length > 0"
      class="pointer-events-none invisible fixed top-0 left-0 -z-10 size-0 overflow-hidden"
      aria-hidden="true"
      inert
      data-dms-mockup-card-captures
    >
      <div
        v-for="redraw in redraws.running.value"
        :key="redraw.id"
        :data-dms-mockup-card-capture="redraw.name"
      >
        <MockupCardCapture
          :name="redraw.name"
          :scheme="redraw.scheme"
          :locale="redraw.locale"
          @settled="(outcome) => redraws.finish(redraw, outcome)"
        />
      </div>
    </div>

    <DmsTablePagination />
    <MockupRenameModal
      v-model:mockup="renaming"
      :saving="isRenaming"
      @submit="rename"
    />
    <MockupOwnAgentModal v-model:open="isAgentOpen" />
  </div>
</template>
