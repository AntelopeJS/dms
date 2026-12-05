<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  AI_EXCLUSIONS_API_PATH,
  type AiExclusionCandidates,
  type PickableTable,
} from "./ai-exclusion-types";

interface Props {
  /** The row edited, from the table's "Edit" action; absent to add one. */
  rowData?: { route?: string };
  onSuccessCallback?: () => void;
}

/**
 * Picks a data route by its page and table, then the fields of it that no
 * AI agent reads, as a checklist of the columns of every table reading it. A
 * field the project's code hides is shown checked and locked.
 */
const props = withDefaults(defineProps<Props>(), {
  rowData: undefined,
  onSuccessCallback: undefined,
});

const { t } = useI18n();
const { processI18n } = useTranslation();
const { $authFetch } = useAuthFetch();
const { presentError } = useApiErrorPresenter();

const candidates = ref<AiExclusionCandidates>();
const isLoading = ref(true);
const hasLoadFailed = ref(false);
const pagePath = ref<string>();
const tableId = ref<string>();
const excluded = ref(new Set<string>());
const isSaving = ref(false);

const editedRoute = computed(() => props.rowData?.route);
const pages = computed(() => candidates.value?.pages ?? []);
const page = computed(() => pages.value.find((p) => p.path === pagePath.value));
const tables = computed(() => page.value?.tables ?? []);
const table = computed(() => tables.value.find((c) => c.id === tableId.value));
const route = computed(() => editedRoute.value ?? table.value?.route);
const checklist = computed(() =>
  candidates.value?.routes.find((r) => r.route === route.value),
);
const editableFields = computed(
  () => checklist.value?.fields.filter((f) => !f.isHiddenInCode) ?? [],
);
const isExisting = computed(() =>
  editableFields.value.some((f) => f.isExcluded),
);
const isSavable = computed(
  () =>
    route.value !== undefined &&
    checklist.value !== undefined &&
    (excluded.value.size > 0 || isExisting.value),
);

function tableLabel(item: PickableTable): string {
  const title = processI18n(item.title);
  return item.position === undefined ? title : `${title} (${item.position})`;
}

const pageItems = computed(() =>
  pages.value.map((p) => ({ label: processI18n(p.title), value: p.path })),
);
const tableItems = computed(() =>
  tables.value.map((c) => ({ label: tableLabel(c), value: c.id })),
);

watch(pagePath, () => {
  tableId.value = tables.value.length === 1 ? tables.value[0]?.id : undefined;
});
watch(
  checklist,
  (current) => {
    excluded.value = new Set(
      current?.fields
        .filter((f) => f.isExcluded && !f.isHiddenInCode)
        .map((f) => f.field),
    );
  },
  { immediate: true },
);

onMounted(async () => {
  try {
    candidates.value = await $authFetch<AiExclusionCandidates>(
      `${AI_EXCLUSIONS_API_PATH}/candidates`,
    );
  } catch {
    hasLoadFailed.value = true;
  } finally {
    isLoading.value = false;
  }
});

function toggle(field: string) {
  const next = new Set(excluded.value);
  if (next.has(field)) next.delete(field);
  else next.add(field);
  excluded.value = next;
}

async function save(): Promise<void> {
  if (!isSavable.value || route.value === undefined) return;
  isSaving.value = true;
  try {
    await $authFetch(`${AI_EXCLUSIONS_API_PATH}/entries`, {
      method: "PUT",
      body: { route: route.value, fields: [...excluded.value] },
    });
    props.onSuccessCallback?.();
  } catch (error) {
    presentError(error, {
      fallbackKey: "page.settings.ai_exclusions.editor_ui.failed",
    });
  } finally {
    isSaving.value = false;
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UAlert
      v-if="hasLoadFailed"
      color="error"
      variant="subtle"
      icon="i-ph-warning"
      :title="t('page.settings.ai_exclusions.editor_ui.load_failed')"
    />
    <template v-if="!editedRoute">
      <p v-if="candidates && pages.length === 0" class="text-muted text-sm">
        {{ t("page.settings.ai_exclusions.editor_ui.none") }}
      </p>
      <UFormField :label="t('page.settings.ai_exclusions.editor_ui.page')">
        <USelectMenu
          v-model="pagePath"
          :items="pageItems"
          value-key="value"
          :loading="isLoading"
          class="w-full"
        />
      </UFormField>
      <UFormField :label="t('page.settings.ai_exclusions.editor_ui.table')">
        <USelectMenu
          v-model="tableId"
          :items="tableItems"
          value-key="value"
          :disabled="!page"
          class="w-full"
        />
      </UFormField>
    </template>
    <template v-if="route && checklist">
      <p class="text-sm">
        <span class="text-muted">
          {{ t("page.settings.ai_exclusions.editor_ui.route") }}
        </span>
        <code class="ms-2">{{ route }}</code>
      </p>
      <p v-if="!editedRoute && isExisting" class="text-muted text-sm">
        {{ t("page.settings.ai_exclusions.editor_ui.existing") }}
      </p>
      <ul class="grid grid-cols-1 gap-1 sm:grid-cols-2">
        <li v-for="item in checklist.fields" :key="item.field">
          <button
            type="button"
            role="checkbox"
            :aria-checked="item.isHiddenInCode || excluded.has(item.field)"
            :aria-disabled="item.isHiddenInCode"
            :disabled="item.isHiddenInCode"
            :data-field="item.field"
            class="hover:bg-elevated focus-visible:outline-primary flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm focus-visible:outline-2 disabled:cursor-not-allowed"
            :class="
              item.isHiddenInCode || excluded.has(item.field)
                ? 'bg-warning/10'
                : undefined
            "
            @click="toggle(item.field)"
          >
            <UIcon
              :name="
                item.isHiddenInCode
                  ? 'i-ph-lock-simple'
                  : excluded.has(item.field)
                    ? 'i-ph-eye-slash'
                    : 'i-ph-eye'
              "
              class="shrink-0"
              :class="
                item.isHiddenInCode || excluded.has(item.field)
                  ? 'text-warning'
                  : 'text-dimmed'
              "
            />
            <span class="min-w-0 flex-1 break-words">
              {{ processI18n(item.header) }}
              <code
                v-if="item.header !== item.field"
                class="text-muted ms-1 text-xs break-all"
              >
                {{ item.field }}
              </code>
            </span>
            <UBadge
              v-if="item.isHiddenInCode"
              :label="t('page.settings.ai_exclusions.editor_ui.in_code')"
              color="neutral"
              variant="subtle"
              size="sm"
              class="shrink-0"
            />
            <UBadge
              v-else-if="!item.isShown"
              :label="t('page.settings.ai_exclusions.editor_ui.not_found')"
              color="warning"
              variant="subtle"
              size="sm"
              class="shrink-0"
            />
          </button>
        </li>
      </ul>
    </template>
    <div class="flex justify-end">
      <UButton
        color="primary"
        icon="i-ph-eye-slash"
        :label="t('page.settings.ai_exclusions.editor_ui.save')"
        :disabled="!isSavable"
        :loading="isSaving"
        @click="save"
      />
    </div>
  </div>
</template>
