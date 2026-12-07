<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from "vue";
import type { TableViewDisplayContext } from "../../composables/table-view/types";
import DmsTableEmpty from "../components/table/TableEmpty.vue";
import DmsTablePagination from "../components/table/TablePagination.vue";
import { useAssistantActions } from "../composables/block-preview/useAssistantActions";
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
import MockupCreateModal from "./MockupCreateModal.vue";
import MockupOwnAgentLine from "./MockupOwnAgentLine.vue";
import MockupOwnAgentModal from "./MockupOwnAgentModal.vue";
import MockupRenameModal from "./MockupRenameModal.vue";
import { syncFromBuild } from "./resync";
import { submitMockup, type MockupDraft } from "./submitMockup";

/**
 * The display of the Mockups page: a "New mockup" card first, then one card
 * per mockup. A card opens the mockup's viewer and has a menu to rename, copy
 * or delete it. The new mockup card opens one form, from the current app:
 * with the DMS assistant it asks for a title, a description, files and
 * images, and a database, creates the mockup, hands the assistant a request
 * to fill it in, and opens the viewer; without one it asks for the title
 * alone. A line under the New mockup button opens the own-agent panel, which
 * lists the prompts to copy into a coding agent of the developer's own. Once
 * mounted, it releases the Overview's captures of every mockup
 * the full list no longer names.
 *
 * Another page opens the form with a link to `/mockups?new=1`: the form
 * opens once and the query is removed from the address. `title` and
 * `description` prefill its fields:
 *
 * ```
 * /mockups?new=1&title=Order%20desk&description=A%20back%20office%20for%20orders
 * ```
 */
const props = defineProps<{ context: TableViewDisplayContext }>();

const SKELETON_COUNT = 6;
const VIEWER_PATH = "/mockup";
/** The query keys that open the form and prefill it; none stays in the address once the form is open. */
const NEW_QUERY_KEYS: readonly string[] = ["new", "title", "description"];
const NEW_QUERY_VALUE = "1";

const { t } = useI18n();
const { $authFetch } = useAuthFetch();
const { presentError } = useApiErrorPresenter();
const { confirm } = useConfirm();
const toast = useToast();
const router = useDmsRouter();
const route = useDmsRoute();
const assistant = useAssistantActions();

/** The path of the built page being synced into its mockup, while it is. */
const resyncing = ref<string>();
const renaming = shallowRef<MockupSummary>();
const isRenaming = ref(false);
const isNewOpen = ref(false);
const isCreating = ref(false);
const isAgentOpen = ref(false);
/** What the form starts with the next time it opens, from the address. */
const prefill = shallowRef<{ title?: string; description?: string }>();

const mockups = computed(() =>
  props.context.items.flatMap((row) => parseMockupSummary(row) ?? []),
);

onMounted(() => releaseVanishedMockupCaptures($authFetch));

function labelOf(mockup: MockupSummary): string {
  return mockup.title || mockup.name;
}

function newMockup(): void {
  prefill.value = undefined;
  isNewOpen.value = true;
}

function openFromAddress(): void {
  if (readQueryValue(route.query.new) !== NEW_QUERY_VALUE) return;
  prefill.value = {
    title: readQueryValue(route.query.title),
    description: readQueryValue(route.query.description),
  };
  isNewOpen.value = true;
  const kept = Object.entries(route.query).filter(
    ([key]) => !NEW_QUERY_KEYS.includes(key),
  );
  detach(router.replace({ query: Object.fromEntries(kept) }));
}

onMounted(openFromAddress);
watch(() => route.query.new, openFromAddress);

function viewerOf(name: string): string {
  return `${VIEWER_PATH}?name=${encodeURIComponent(name)}`;
}

function open(mockup: MockupSummary): void {
  void router.push(viewerOf(mockup.name));
}

async function create(draft: MockupDraft): Promise<void> {
  isCreating.value = true;
  try {
    const name = await submitMockup(
      { fetch: $authFetch, assistant: assistant.value, t },
      draft,
    );
    isNewOpen.value = false;
    await router.push(viewerOf(name));
  } catch (error) {
    presentError(error, { fallbackKey: "dms.mockup.new_failed" });
  } finally {
    isCreating.value = false;
  }
}

async function resync(mockup: string, path: string): Promise<void> {
  resyncing.value = path;
  try {
    await router.push(await syncFromBuild($authFetch, mockup, { path }));
  } catch (error) {
    presentError(error, { fallbackKey: "dms.mockup.resync_failed" });
  } finally {
    resyncing.value = undefined;
  }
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
        <USkeleton class="h-[172px] rounded-none" />
        <div
          class="border-default flex flex-1 flex-col gap-1.5 border-t px-3.5 pt-3 pb-3"
        >
          <USkeleton class="h-6 w-2/3" />
          <USkeleton class="h-[17px] w-1/2" />
          <div class="border-default mt-auto border-t pt-2">
            <USkeleton class="h-[17px] w-1/3" />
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
        <button
          type="button"
          class="border-accented text-muted hover:border-primary hover:text-highlighted focus-visible:outline-primary flex min-h-[280px] w-full flex-1 flex-col items-center justify-center gap-3 rounded-[var(--dms-radius-card)] border border-dashed p-6 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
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
        </button>
        <MockupOwnAgentLine @open="isAgentOpen = true" />
      </li>
      <MockupCard
        v-for="mockup in mockups"
        :key="mockup.name"
        :mockup="mockup"
        :resyncing="resyncing"
        @open="open(mockup)"
        @rename="renaming = mockup"
        @duplicate="duplicate(mockup)"
        @delete="remove(mockup)"
        @resync="(path) => resync(mockup.name, path)"
      />
    </ul>

    <DmsTablePagination />
    <MockupRenameModal
      v-model:mockup="renaming"
      :saving="isRenaming"
      @submit="rename"
    />
    <MockupCreateModal
      v-model:open="isNewOpen"
      :saving="isCreating"
      :has-assistant="assistant !== null"
      :prefill="prefill"
      @submit="create"
    />
    <MockupOwnAgentModal v-model:open="isAgentOpen" />
  </div>
</template>
