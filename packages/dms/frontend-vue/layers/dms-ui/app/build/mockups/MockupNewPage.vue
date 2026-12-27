<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  useAssistantActions,
  useAssistantSignIn,
} from "../composables/block-preview/useAssistantActions";
import { useMockupOwnAgentDraft } from "../composables/block-preview/useMockupOwnAgentDraft";
import { readQueryValue } from "../utils/mockup";
import { mockupViewerPath, STUDIO_PATH } from "../utils/mockupLinks";
import MockupCreateDatabase from "./MockupCreateDatabase.vue";
import MockupCreateFiles from "./MockupCreateFiles.vue";
import MockupNewSummary from "./MockupNewSummary.vue";
import { summarizeNewMockup } from "./newMockupSummary";
import { proposeMockupTitle } from "./proposeMockupTitle";
import { submitMockup, type MockupDatabaseChoice } from "./submitMockup";

/**
 * The page that creates a mockup, at `/studio/new`. It asks for what the
 * mockup is (a description, the main field), its title, which its folder name
 * is made from and which follows the description until it is typed over, the
 * files and images to draw it from, and, with the DMS assistant, the database
 * to draw it over. With the assistant, it creates the mockup, hands the
 * assistant a request to fill it in, and opens the viewer. Without, it creates
 * the mockup with its files, and the viewer opens with the own-agent panel
 * showing the request to copy into the developer's own coding agent. At its
 * top is the slot where dms-assistant draws its "connect the assistant"
 * block, the one provided under `ASSISTANT_SIGN_IN_KEY`; the page works
 * without it. `?title=` and `?description=` prefill the fields; the page then
 * asks before it sends the assistant what a link wrote. Beside the
 * form, and below it on a narrow screen, a column says what the form as it
 * stands will get, from the form alone: no request, no AI.
 */
const MAX_TITLE_LENGTH = 120;
const DESCRIPTION_ROWS = 10;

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
const database = ref<MockupDatabaseChoice>();
const databaseTables = ref<number>();
const isDatabasePending = ref(false);
const isCreating = ref(false);

const hasAssistant = computed(() => assistant.value !== null);
const title = computed({
  get: () => typedTitle.value ?? proposeMockupTitle(description.value),
  set: (value: string) => {
    typedTitle.value = value;
  },
});

watch(hasAssistant, (isThere) => {
  if (isThere) return;
  database.value = undefined;
  databaseTables.value = undefined;
  isDatabasePending.value = false;
});

const summary = computed(() =>
  summarizeNewMockup({
    title: title.value,
    description: description.value,
    files: files.value,
    ...(database.value && {
      database: {
        connection: database.value.connection,
        ...(databaseTables.value !== undefined && {
          tables: databaseTables.value,
        }),
      },
    }),
    hasAssistant: hasAssistant.value,
    pageWords: t("dms.mockup.new_summary.page_words")
      .split(",")
      .map((word) => word.trim())
      .filter(Boolean),
  }),
);

const trimmed = computed(() => title.value.trim());
const isWaitingForDatabase = computed(
  () => hasAssistant.value && isDatabasePending.value,
);
const canSubmit = computed(
  () =>
    trimmed.value !== "" && !isCreating.value && !isWaitingForDatabase.value,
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
  <div class="flex w-full flex-col gap-8 xl:flex-row xl:items-start">
    <div class="flex w-full max-w-2xl min-w-0 flex-col gap-6 xl:flex-1">
      <div class="empty:hidden" data-dms-mockup-new-assistant-slot>
        <component :is="signIn" v-if="signIn" />
      </div>

      <form class="space-y-5" data-dms-mockup-new-page @submit.prevent="create">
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
        <MockupCreateFiles v-model:files="files" />
        <template v-if="hasAssistant">
          <MockupCreateDatabase
            v-model:choice="database"
            v-model:pending="isDatabasePending"
            v-model:tables="databaseTables"
            enabled
          />
          <p
            v-if="isWaitingForDatabase"
            class="text-muted text-xs"
            data-dms-mockup-new-database-pending
          >
            {{ t("dms.mockup.new_database_pending") }}
          </p>
        </template>
        <p v-else class="text-muted text-xs" data-dms-mockup-new-own-agent-note>
          {{ t("dms.mockup.new_own_agent_note") }}
        </p>
        <div class="flex justify-end gap-2">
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
            :loading="isCreating"
            :disabled="!canSubmit"
            data-dms-mockup-new-create
          >
            {{ t("dms.mockup.new_create") }}
          </UButton>
        </div>
      </form>
    </div>
    <MockupNewSummary
      :summary="summary"
      class="w-full max-w-2xl xl:sticky xl:top-6 xl:w-80 xl:shrink-0"
    />
  </div>
</template>
