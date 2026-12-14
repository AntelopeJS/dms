<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import type { TableViewDisplayContext } from "../../composables/table-view/types";
import DmsTableEmpty from "../components/table/TableEmpty.vue";
import DmsTablePagination from "../components/table/TablePagination.vue";
import { useMockupBuiltSync } from "../composables/block-preview/useMockupBuiltSync";
import { detach } from "../composables/detach";
import {
  parseMockupSummary,
  readQueryValue,
  type MockupSummary,
} from "../utils/mockup";
import MockupCard from "./MockupCard.vue";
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

/**
 * The display of the Mockups page: a "New mockup" card first, then one card
 * per mockup. A card opens the mockup's viewer and has a menu to rename, copy
 * or delete it. The new mockup card goes to the New mockup page, at
 * `/mockups/new`. A line under the New mockup button opens the own-agent
 * panel, which lists the prompts to copy into a coding agent of the
 * developer's own. Once mounted, it releases the Overview's captures of every
 * mockup the full list no longer names.
 *
 * A link to `/mockups?new=1` still works: the page replaces it with
 * `/mockups/new`, carrying `title` and `description` as the query that
 * prefills the page's fields and dropping every other key:
 *
 * ```
 * /mockups?new=1&title=Order%20desk&description=A%20back%20office%20for%20orders
 * ```
 */
const props = defineProps<{ context: TableViewDisplayContext }>();

const SKELETON_COUNT = 6;
const VIEWER_PATH = "/mockup";
const NEW_PATH = "/mockups/new";
/** The query keys that go with a link to the New mockup page. */
const NEW_PREFILL_KEYS = ["title", "description"] as const;
const NEW_QUERY_VALUE = "1";

const { t } = useI18n();
const { $authFetch } = useAuthFetch();
const { presentError } = useApiErrorPresenter();
const { confirm } = useConfirm();
const toast = useToast();
const router = useDmsRouter();
const route = useDmsRoute();

const builtSync = useMockupBuiltSync();
const renaming = shallowRef<MockupSummary>();
const isRenaming = ref(false);
const isAgentOpen = ref(false);

const mockups = computed(() =>
  props.context.items.flatMap((row) => parseMockupSummary(row) ?? []),
);

onMounted(() => releaseVanishedMockupCaptures($authFetch));

function labelOf(mockup: MockupSummary): string {
  return mockup.title || mockup.name;
}

function newMockup(): void {
  void router.push(NEW_PATH);
}

function openFromAddress(): void {
  if (readQueryValue(route.query.new) !== NEW_QUERY_VALUE) return;
  const query: Record<string, string> = {};
  for (const key of NEW_PREFILL_KEYS) {
    const value = readQueryValue(route.query[key]);
    if (value !== undefined) query[key] = value;
  }
  detach(router.replace({ path: NEW_PATH, query }));
}

onMounted(openFromAddress);
watch(() => route.query.new, openFromAddress);

function viewerOf(name: string): string {
  return `${VIEWER_PATH}?name=${encodeURIComponent(name)}`;
}

function open(mockup: MockupSummary): void {
  void router.push(viewerOf(mockup.name));
}

async function resync(
  mockup: string,
  page: MockupSummary["relatedPages"][number],
): Promise<void> {
  const url = await builtSync.sync(mockup, page);
  if (url !== undefined) await router.push(url);
}

async function rename(change: MockupRenameRequest): Promise<void> {
  const target = renaming.value;
  if (!target) return;
  isRenaming.value = true;
  try {
    await renameMockup($authFetch, target.name, change);
    renaming.value = undefined;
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
          class="border-default flex flex-1 flex-col gap-1.5 border-t px-3.5 pt-3 pb-3"
        >
          <USkeleton class="h-6 w-2/3" />
          <USkeleton class="h-4.25 w-1/2" />
          <div class="border-default mt-auto border-t pt-2">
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
          class="border-accented text-muted hover:border-primary hover:text-highlighted min-h-70 flex-1 flex-col justify-center rounded-[var(--dms-radius-card)] border border-dashed p-6 text-center hover:bg-transparent"
          data-dms-mockup-new
          @click="newMockup"
        >
          <span
            class="bg-elevated ring-default grid size-10 place-items-center rounded-full ring-1"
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
        :resyncing="builtSync.syncing.value"
        @open="open(mockup)"
        @rename="renaming = mockup"
        @duplicate="duplicate(mockup)"
        @delete="remove(mockup)"
        @resync="(page) => resync(mockup.name, page)"
      />
    </ul>

    <DmsTablePagination />
    <MockupRenameModal
      v-model:mockup="renaming"
      :saving="isRenaming"
      @submit="rename"
    />
    <MockupOwnAgentModal v-model:open="isAgentOpen" />
  </div>
</template>
