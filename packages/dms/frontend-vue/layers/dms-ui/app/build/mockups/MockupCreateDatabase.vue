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
  engineListed,
  ENGINES,
  type DatabaseEngine,
} from "./database/engines";
import type { ConnectionAccess, DatabaseConnection } from "./database/types";
import {
  existingSource,
  NEW_DATABASE,
  NO_DATABASE,
  useMockupCreateDatabase,
  type DatabaseTables,
} from "./useMockupCreateDatabase";
import type { MockupPromptDatabase } from "./createPrompt";

/**
 * The optional Database section of the create form: draw the mockup over no
 * database, over one the project already connects, or, in development, over a
 * new one connected here. A new one is checked live, written into the project,
 * analysed, and the screens the analysis proposes are listed to tick. The
 * tables of one the project connects are read, without a row, and listed to
 * tick, every one ticked at first; a read that fails says so and blocks
 * nothing. While the builder's routes are missing, one line says to install
 * dms-assistant in place of the section, and when listing the connections
 * failed, one line says so; the form creates either way. `focus` brings the
 * section into view and focuses its first control. `choice` holds the
 * database the create request carries, and `pending` is true while a new
 * database is not ready. `tables` holds the ticked tables of the chosen
 * database, or whether they are still read or failed to be.
 */
const choice = defineModel<MockupPromptDatabase | undefined>("choice");
const pending = defineModel<boolean>("pending", { default: false });
const tables = defineModel<DatabaseTables>("tables", {
  default: () => ({ kind: "none" }),
});

const { t } = useI18n();
const { $authFetch } = useAuthFetch();
const section = useMockupCreateDatabase($authFetch);
const { connect, source, access, ticked } = section;
const { phase } = connect;

const root = ref<HTMLElement>();
const engine = ref<DatabaseEngine>("postgres");
const url = ref("");
const problem = ref<UrlProblem>();

/** The engine's product name, with the database when the connection's id does not already say it. */
function describeConnection({
  id,
  engine: name,
  database,
}: DatabaseConnection) {
  const listed = name ? engineListed(name) : undefined;
  const product = listed ? ENGINES[listed].label : name;
  if (!database || database === id) return product;
  if (!product) return database;
  return t("dms.mockup.new_database_source_database", {
    engine: product,
    database,
  });
}

const sourceItems = computed(() => [
  { label: t("dms.mockup.new_database_none"), value: NO_DATABASE },
  ...section.connections.value.map((connection) => ({
    label: connection.id,
    description: describeConnection(connection),
    value: existingSource(connection.id),
  })),
  { label: t("dms.mockup.new_database_new"), value: NEW_DATABASE },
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

const listFailure = computed(() => {
  const unavailable = section.unavailable.value;
  const text = t("dms.mockup.new_database_list_failed");
  return unavailable?.kind === "failed" && unavailable.reason
    ? `${text} ${unavailable.reason}`
    : text;
});

const isNew = computed(() => source.value === NEW_DATABASE);
const isExisting = computed(() => source.value !== NO_DATABASE && !isNew.value);
const existingTables = computed(() =>
  isExisting.value ? section.tables.value : undefined,
);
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
  (): DatabaseTables => {
    const current = section.tables.value;
    return current.kind === "read"
      ? {
          kind: "read",
          screens: current.screens.filter((screen) =>
            ticked.value.includes(screen.relation),
          ),
        }
      : current;
  },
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

defineExpose({
  /** Brings the section into view and focuses its first control, or the line that stands for it. */
  focus: () => {
    const element = root.value;
    if (!element) return;
    element.scrollIntoView({ block: "center", behavior: "smooth" });
    const control = element.querySelector<HTMLElement>("button, select, input");
    (control ?? element).focus({ preventScroll: true });
  },
});

function toggle(relation: string, isTicked: boolean): void {
  ticked.value = isTicked
    ? [...ticked.value, relation]
    : ticked.value.filter((kept) => kept !== relation);
}
</script>

<template>
  <fieldset
    v-if="section.isShown.value"
    ref="root"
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

    <template v-if="existingTables">
      <UFormField :label="t('dms.mockup.new_database_mockup_access')">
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
      <p
        v-if="existingTables.kind === 'reading'"
        role="status"
        class="text-muted text-sm"
        data-dms-mockup-new-database-tables-reading
      >
        {{ t("dms.mockup.new_database_tables_reading") }}
      </p>
      <p
        v-else-if="existingTables.kind === 'failed'"
        role="alert"
        class="text-warning text-sm"
        data-dms-mockup-new-database-tables-failed
      >
        {{ t("dms.mockup.new_database_tables_failed") }}
      </p>
      <fieldset
        v-else-if="existingTables.kind === 'read'"
        class="space-y-2"
        data-dms-mockup-new-database-screens
      >
        <legend class="text-muted text-xs">
          {{
            existingTables.screens.length
              ? t("dms.mockup.new_database_tables_pick")
              : t("dms.mockup.new_database_tables_none")
          }}
        </legend>
        <UCheckbox
          v-for="screen in existingTables.screens"
          :key="screen.relation"
          :model-value="ticked.includes(screen.relation)"
          :label="screen.title"
          :description="
            screen.title === screen.relation ? undefined : screen.relation
          "
          :data-dms-mockup-new-database-screen="screen.relation"
          @update:model-value="toggle(screen.relation, $event === true)"
        />
      </fieldset>
    </template>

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

      <p v-else-if="busy" role="status" class="text-muted text-sm">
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
          :description="
            screen.title === screen.relation ? undefined : screen.relation
          "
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
  <div
    v-else-if="section.unavailable.value"
    ref="root"
    tabindex="-1"
    class="space-y-1"
    :data-dms-mockup-new-database-unavailable="section.unavailable.value.kind"
  >
    <p class="text-highlighted text-sm font-medium">
      {{ t("dms.mockup.new_database_label") }}
    </p>
    <p
      v-if="section.unavailable.value.kind === 'missing'"
      class="text-muted text-xs"
    >
      {{ t("dms.mockup.new_database_missing") }}
    </p>
    <p v-else role="alert" class="text-warning text-xs">
      {{ listFailure }}
    </p>
  </div>
</template>
