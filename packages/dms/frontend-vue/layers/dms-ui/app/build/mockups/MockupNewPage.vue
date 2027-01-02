<script setup lang="ts">
import { computed, ref, useId } from "vue";
import {
  useAssistantActions,
  useAssistantSignIn,
} from "../composables/block-preview/useAssistantActions";
import { useMockupOwnAgentDraft } from "../composables/block-preview/useMockupOwnAgentDraft";
import { SIDE_PANEL_ROOM_CLASS } from "../composables/layout/sidePanelState";
import { MAX_TITLE_LENGTH, readQueryValue } from "../utils/mockup";
import { mockupViewerPath, STUDIO_PATH } from "../utils/mockupLinks";
import type { MockupPromptDatabase } from "./createPrompt";
import MockupCreateDatabase from "./MockupCreateDatabase.vue";
import MockupCreateFiles from "./MockupCreateFiles.vue";
import MockupNewSummary from "./MockupNewSummary.vue";
import type { ReceivedDatabase } from "./newMockupSummary";
import { proposeMockupTitle } from "./proposeMockupTitle";
import { submitMockup } from "./submitMockup";
import type { DatabaseTables } from "./useMockupCreateDatabase";

/**
 * The page that creates a mockup, at `/studio/new`, centred under its title.
 * Its form asks for the mockup's title, which its folder name is made from
 * and which follows the request until it is typed over, the request (what the
 * mockup is), the files and images to draw it from, and the database to draw
 * it over and which of its tables, which the routes of dms-assistant list
 * whether or not its assistant is signed in. With the assistant, it creates
 * the mockup, hands the assistant a request to fill it in, and opens the
 * viewer. Without, it creates the mockup the same way, and the viewer opens
 * with the own-agent panel showing the same request to copy into the
 * developer's own coding agent. At its top is the slot where
 * dms-assistant draws its "connect the assistant" block, the one provided
 * under `ASSISTANT_SIGN_IN_KEY`; the page works without it. `?title=` and
 * `?description=` prefill the fields; the page then asks before it sends the
 * assistant what a link wrote. Beside the form, and below it on a narrow
 * screen, a column says what the AI will receive, from the form alone, lets
 * each file be removed and leads to the field that adds more. Cancel
 * and Create stay in a bar at the bottom of the screen, beside the side panel
 * when one is open.
 */
const DESCRIPTION_ROWS = 10;

const formId = useId();
const { t } = useI18n();
const { $authFetch } = useAuthFetch();
const { presentError } = useApiErrorPresenter();
const { confirm } = useConfirm();
const router = useDmsRouter();
const route = useDmsRoute();
const assistant = useAssistantActions();
const signIn = useAssistantSignIn();
const ownAgentDraft = useMockupOwnAgentDraft();

const linkedDescription = readQueryValue(route.query.description);
const linkedTitle = readQueryValue(route.query.title)?.slice(
  0,
  MAX_TITLE_LENGTH,
);
const description = ref(linkedDescription ?? "");
const typedTitle = ref<string | undefined>(linkedTitle);
const files = ref<File[]>([]);
const database = ref<MockupPromptDatabase>();
const databaseTables = ref<DatabaseTables>({ kind: "none" });
const isDatabasePending = ref(false);
const isCreating = ref(false);
const filesField = ref<InstanceType<typeof MockupCreateFiles>>();
const databaseField = ref<InstanceType<typeof MockupCreateDatabase>>();

const hasAssistant = computed(() => assistant.value !== null);
const title = computed({
  get: () => typedTitle.value ?? proposeMockupTitle(description.value),
  set: (value: string) => {
    typedTitle.value = value;
  },
});

const receivedDatabase = computed((): ReceivedDatabase => {
  if (isDatabasePending.value) return { kind: "waiting" };
  if (!database.value) return { kind: "none" };
  const tables = databaseTables.value;
  if (tables.kind === "read") {
    return { kind: "read", tables: tables.screens.length };
  }
  return tables.kind === "failed" ? tables : { kind: "reading" };
});
const receivedTables = computed(() =>
  database.value && databaseTables.value.kind === "read"
    ? databaseTables.value.screens
    : [],
);

const trimmed = computed(() => title.value.trim());
const canSubmit = computed(
  () => trimmed.value !== "" && !isCreating.value && !isDatabasePending.value,
);

/** Whether to send the assistant a request a link filled in. */
async function mayCreate(): Promise<boolean> {
  if (!hasAssistant.value || !(linkedDescription || linkedTitle)) return true;
  return confirm({
    title: t("dms.mockup.new_link_title"),
    description: t("dms.mockup.new_link_description"),
    confirmLabel: t("dms.mockup.new_create"),
  });
}

async function create(): Promise<void> {
  if (!canSubmit.value || !(await mayCreate())) return;
  isCreating.value = true;
  try {
    const created = await submitMockup(
      { fetch: $authFetch, assistant: assistant.value, t },
      {
        title: trimmed.value,
        description: description.value,
        files: files.value,
        ...(database.value && { database: database.value }),
      },
    );
    if (created.ownAgentPrompt !== undefined) {
      ownAgentDraft.offer(created.name, created.ownAgentPrompt);
    }
    await router.push(mockupViewerPath(created.name));
  } catch (error) {
    presentError(error, { fallbackKey: "dms.mockup.new_failed" });
  } finally {
    isCreating.value = false;
  }
}
</script>

<template>
  <div data-dms-mockup-new>
    <div class="mx-auto w-full max-w-6xl pb-20">
      <h1 class="text-highlighted text-xl font-semibold">
        {{ t("dms.mockup.new_title") }}
      </h1>
      <p class="text-muted mt-1 mb-5 text-sm">
        {{ t("dms.mockup.new_hint") }}
      </p>
      <div class="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div
          class="border-default bg-elevated border-thin flex min-w-0 flex-col gap-6 rounded-md p-5"
        >
          <div class="empty:hidden" data-dms-mockup-new-assistant-slot>
            <component :is="signIn" v-if="signIn" />
          </div>

          <form
            :id="formId"
            class="space-y-5"
            data-dms-mockup-new-page
            @submit.prevent="create"
          >
            <UFormField
              :label="t('dms.mockup.new_title_label')"
              :help="t('dms.mockup.new_title_help')"
              required
            >
              <UInput
                v-model="title"
                class="w-full"
                :maxlength="MAX_TITLE_LENGTH"
                :placeholder="t('dms.mockup.new_title_placeholder')"
                data-dms-mockup-new-title
              />
            </UFormField>
            <UFormField :label="t('dms.mockup.new_description_label')">
              <UTextarea
                v-model="description"
                class="w-full"
                autofocus
                :rows="DESCRIPTION_ROWS"
                :placeholder="t('dms.mockup.new_description_placeholder')"
                data-dms-mockup-new-description
              />
            </UFormField>
            <MockupCreateFiles ref="filesField" v-model:files="files" />
            <MockupCreateDatabase
              ref="databaseField"
              v-model:choice="database"
              v-model:pending="isDatabasePending"
              v-model:tables="databaseTables"
            />
            <p
              v-if="isDatabasePending"
              class="text-muted text-xs"
              data-dms-mockup-new-database-pending
            >
              {{ t("dms.mockup.new_database_pending") }}
            </p>
            <p v-if="!hasAssistant" class="text-muted text-xs">
              {{ t("dms.mockup.new_own_agent_note") }}
            </p>
          </form>
        </div>
        <MockupNewSummary
          :title="title"
          :description="description"
          :files="files"
          :database="receivedDatabase"
          :tables="receivedTables"
          :connection="database?.connection"
          :has-assistant="hasAssistant"
          class="lg:sticky lg:top-0"
          @remove="files = files.filter((kept) => kept !== $event)"
          @add-files="filesField?.open()"
          @pick-database="databaseField?.focus()"
        />
      </div>
    </div>
    <div
      class="border-default bg-default border-t-thin fixed inset-x-0 bottom-0 z-10 px-4 py-3 sm:px-6"
      :class="SIDE_PANEL_ROOM_CLASS"
      data-dms-mockup-new-actions
    >
      <div class="mx-auto flex max-w-6xl justify-end gap-2">
        <UButton
          type="button"
          color="neutral"
          variant="ghost"
          data-dms-mockup-new-cancel
          @click="router.push(STUDIO_PATH)"
        >
          {{ t("dms.mockup.cancel") }}
        </UButton>
        <UButton
          type="submit"
          :form="formId"
          :loading="isCreating"
          :disabled="!canSubmit"
          data-dms-mockup-new-create
        >
          {{ t("dms.mockup.new_create") }}
        </UButton>
      </div>
    </div>
  </div>
</template>
