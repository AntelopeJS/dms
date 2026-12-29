<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  connectFailureText,
  busyText,
  urlProblemText,
} from "./database/messages";
import type { UrlProblem } from "./database/connectUrl";
import {
  DATABASE_ENGINES,
  ENGINES,
  type DatabaseEngine,
} from "./database/engines";
import type { ConnectionAccess } from "./database/types";
import {
  existingSource,
  NEW_DATABASE,
  NO_DATABASE,
  useMockupCreateDatabase,
} from "./useMockupCreateDatabase";
import type { MockupDatabaseChoice } from "./submitMockup";

/**
 * The optional Database section of the create form: draw the mockup over no
 * database, over one the project already connects, or, in development, over a
 * new one connected here. A new one is checked live, written into the project,
 * analysed, and the screens the analysis proposes are listed to tick. The
 * section is absent while the builder's routes do not answer, and sends no
 * request while `enabled` is false. `choice` holds the database the create
 * request carries, and `pending` is true while a new database is not ready.
 * `tables` holds how many tables the analysis of a new database read, and is
 * undefined for any other choice: a connection that already existed is not
 * read here.
 */
const props = defineProps<{ enabled: boolean }>();
const choice = defineModel<MockupDatabaseChoice | undefined>("choice");
const pending = defineModel<boolean>("pending", { default: false });
const tables = defineModel<number | undefined>("tables");

const { t } = useI18n();
const { $authFetch } = useAuthFetch();
const section = useMockupCreateDatabase({
  isEnabled: () => props.enabled,
  fetch: $authFetch,
});
const { connect, source, access, ticked } = section;
const { phase } = connect;

const engine = ref<DatabaseEngine>("postgres");
const url = ref("");
const problem = ref<UrlProblem>();

const sourceItems = computed(() => [
  { label: t("dms.mockup.new_database_none"), value: NO_DATABASE },
  ...section.connections.value.map(({ id, engine: kind, database }) => ({
    label: [id, kind, database].filter(Boolean).join(" · "),
    value: existingSource(id),
  })),
  ...(section.canConnectNew
    ? [{ label: t("dms.mockup.new_database_new"), value: NEW_DATABASE }]
    : []),
]);
const engineItems = DATABASE_ENGINES.map((value) => ({
  label: ENGINES[value].label,
  value,
}));
const accessItems = computed(
  (): { label: string; value: ConnectionAccess }[] => [
    { label: t("dms.mockup.new_database_access_read"), value: "read" },
    {
      label: t("dms.mockup.new_database_access_read_write"),
      value: "read-write",
    },
  ],
);

const isNew = computed(() => source.value === NEW_DATABASE);
const isExisting = computed(() => source.value !== NO_DATABASE && !isNew.value);
const connectionAccess = computed(() => {
  const { access: current } =
    section.connections.value.find(
      ({ id }) => existingSource(id) === source.value,
    ) ?? {};
  return accessItems.value.find(({ value }) => value === current)?.label;
});
const isAsking = computed(
  () => phase.value.kind === "form" || phase.value.kind === "failed",
);
const busy = computed(() => busyText(t, phase.value));
const failure = computed(() =>
  phase.value.kind === "failed"
    ? connectFailureText(t, phase.value.failure)
    : undefined,
);
const install = computed(() =>
  phase.value.kind === "failed" && phase.value.failure.kind === "unreachable"
    ? phase.value.failure.install
    : undefined,
);
const analysed = computed(() =>
  phase.value.kind === "analysed" ? phase.value : undefined,
);
const problemText = computed(() =>
  problem.value ? urlProblemText(t, problem.value, engine.value) : undefined,
);

watch(section.choice, (next) => (choice.value = next), { immediate: true });
watch(section.isPending, (next) => (pending.value = next), { immediate: true });
watch(
  () => (isNew.value ? analysed.value?.tables : undefined),
  (next) => (tables.value = next),
  { immediate: true },
);
watch(
  () => phase.value.kind,
  (kind) => {
    if (kind !== "form" && kind !== "checking" && kind !== "failed") {
      url.value = "";
    }
  },
);
watch([source, engine], () => (problem.value = undefined));

async function submitConnect(): Promise<void> {
  problem.value = (await connect.connect(engine.value, url.value)) ?? undefined;
}

function toggle(relation: string, isTicked: boolean): void {
  ticked.value = isTicked
    ? [...ticked.value, relation]
    : ticked.value.filter((kept) => kept !== relation);
}
</script>

<template>
  <fieldset
    v-if="section.isShown.value"
    class="space-y-3"
    data-dms-mockup-new-database
  >
    <legend class="text-highlighted mb-2 text-sm font-medium">
      {{ t("dms.mockup.new_database_label") }}
    </legend>
    <UFormField :label="t('dms.mockup.new_database_source')">
      <USelect
        v-model="source"
        :items="sourceItems"
        class="w-full"
        data-dms-mockup-new-database-source
      />
    </UFormField>

    <UFormField
      v-if="isExisting"
      :label="t('dms.mockup.new_database_mockup_access')"
    >
      <div class="text-muted mb-2 space-y-1 text-xs">
        <p v-if="connectionAccess" data-dms-mockup-new-database-access-now>
          {{
            t("dms.mockup.new_database_access_now", {
              access: connectionAccess,
            })
          }}
        </p>
        <p data-dms-mockup-new-database-access-effect>
          {{ t("dms.mockup.new_database_access_effect") }}
        </p>
      </div>
      <URadioGroup
        v-model="access"
        :items="accessItems"
        orientation="horizontal"
        data-dms-mockup-new-database-access
      />
    </UFormField>

    <div
      v-else-if="isNew"
      class="space-y-3"
      data-dms-mockup-new-database-connect
    >
      <template v-if="isAsking">
        <UFormField :label="t('dms.mockup.new_database_engine')">
          <USelect
            v-model="engine"
            :items="engineItems"
            class="w-full"
            data-dms-mockup-new-database-engine
          />
        </UFormField>
        <UFormField
          :label="t('dms.mockup.new_database_url')"
          :hint="t('dms.mockup.new_database_url_hint')"
          :error="problemText"
        >
          <UInput
            v-model="url"
            type="password"
            autocomplete="off"
            class="w-full"
            data-dms-mockup-new-database-url
            @keydown.enter.prevent="submitConnect"
          />
        </UFormField>
        <p
          v-if="failure"
          role="alert"
          class="text-error text-sm"
          data-dms-mockup-new-database-failure
        >
          {{ failure }}
        </p>
        <code
          v-if="install"
          class="bg-elevated block rounded-md p-2 text-xs break-all"
          data-dms-mockup-new-database-install
        >
          {{ install }}
        </code>
        <UButton
          type="button"
          color="neutral"
          variant="outline"
          :disabled="url.trim() === ''"
          data-dms-mockup-new-database-connect-button
          @click="submitConnect"
        >
          {{ t("dms.mockup.new_database_connect") }}
        </UButton>
      </template>

      <p
        v-else-if="busy"
        role="status"
        class="text-muted text-sm"
        data-dms-mockup-new-database-busy
      >
        {{ busy }}
      </p>

      <template v-else-if="phase.kind === 'choosing'">
        <UFormField :label="t('dms.mockup.new_database_access')">
          <p class="text-muted mb-2 text-xs">
            {{ t("dms.mockup.new_database_can_write") }}
          </p>
          <div class="flex gap-2">
            <UButton
              v-for="item in accessItems"
              :key="item.value"
              type="button"
              color="neutral"
              variant="outline"
              :data-dms-mockup-new-database-choose="item.value"
              @click="connect.choose(item.value)"
            >
              {{ item.label }}
            </UButton>
          </div>
        </UFormField>
      </template>

      <fieldset
        v-else-if="analysed"
        class="space-y-2"
        data-dms-mockup-new-database-screens
      >
        <legend class="text-muted text-xs">
          {{
            t("dms.mockup.new_database_analysed", {
              tables: String(analysed.tables),
              connection: analysed.connection,
            })
          }}
        </legend>
        <p v-if="!analysed.screens.length" class="text-muted text-sm">
          {{ t("dms.mockup.new_database_no_screens") }}
        </p>
        <UCheckbox
          v-for="screen in analysed.screens"
          :key="screen.relation"
          :model-value="ticked.includes(screen.relation)"
          :label="screen.title"
          :description="screen.relation"
          :data-dms-mockup-new-database-screen="screen.relation"
          @update:model-value="toggle(screen.relation, $event === true)"
        />
      </fieldset>
      <UButton
        v-if="!isAsking"
        type="button"
        size="xs"
        color="neutral"
        variant="ghost"
        data-dms-mockup-new-database-reset
        @click="connect.reset()"
      >
        {{ t("dms.mockup.new_database_reset") }}
      </UButton>
    </div>
  </fieldset>
</template>
