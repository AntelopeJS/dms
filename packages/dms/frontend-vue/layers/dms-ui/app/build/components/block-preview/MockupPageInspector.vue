<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import type { MockupEdit } from "../../utils/mockupEdit";
import {
  headerActionJson,
  MOCKUP_PAGE_ID_PATTERN,
  pageHeaderActions,
  pageText,
  slugify,
  type MockupHeaderAction,
  type MockupSpecDocument,
} from "../../utils/mockupSpec";
import { displayTitle } from "../../utils/mockupTitles";
import MockupHeaderActions from "./MockupHeaderActions.vue";
import MockupIconInput from "./MockupIconInput.vue";

/**
 * The open page's settings: its title, its URL (which is its id), and what its
 * header shows besides the title: its icon, its description and its buttons.
 * A page that extends an existing page is drawn with that page's icon, which
 * the inspector shows and the spec cannot change.
 */
const props = defineProps<{
  spec: MockupSpecDocument;
  page: number;
  /** The page as the viewer draws it. */
  drawn?: Pick<MockupPageState, "icon" | "place">;
}>();
const emit = defineEmits<{ edit: [edit: MockupEdit, coalesceKey?: string] }>();

const { t } = useI18n();
const { processI18n } = useTranslation();

const entry = computed(() => props.spec.pages[props.page]);
const isExtension = computed(() => props.drawn?.place.kind === "extension");
const icon = computed(() => {
  if (isExtension.value) return props.drawn?.icon ?? "";
  return entry.value ? pageText(entry.value, "icon") : "";
});
const description = computed(() =>
  entry.value ? pageText(entry.value, "description") : "",
);
const headerActions = computed(() =>
  entry.value ? pageHeaderActions(entry.value) : [],
);
const url = ref("");
const isUrlRefused = ref(false);

watch(
  () => entry.value?.id,
  (id) => {
    url.value = id ?? "";
    isUrlRefused.value = false;
  },
  { immediate: true },
);

function setTitle(title: string | number): void {
  const page = entry.value?.id;
  if (!page) return;
  emit(
    "edit",
    { kind: "updatePage", page, title: String(title) },
    `page:${page}:title`,
  );
}

function setHeaderText(
  field: "icon" | "description",
  value: string | number,
): void {
  const page = entry.value?.id;
  if (!page) return;
  emit(
    "edit",
    { kind: "updatePage", page, [field]: String(value) },
    `page:${page}:${field}`,
  );
}

function setHeaderActions(
  actions: MockupHeaderAction[],
  coalesceKey?: string,
): void {
  const page = entry.value?.id;
  if (!page) return;
  emit(
    "edit",
    { kind: "updatePage", page, headerActions: actions.map(headerActionJson) },
    coalesceKey,
  );
}

function commitUrl(): void {
  const page = entry.value?.id;
  if (!page) return;
  if (url.value === page) {
    isUrlRefused.value = false;
    return;
  }
  const id = slugify(url.value);
  const isTaken = props.spec.pages.some(
    (other) => other.id === id && other.id !== page,
  );
  isUrlRefused.value = !MOCKUP_PAGE_ID_PATTERN.test(id) || isTaken;
  if (isUrlRefused.value) return;
  url.value = id;
  if (id !== page) emit("edit", { kind: "updatePage", page, id });
}

const FIELD_UI = {
  label: "text-muted block text-xs font-medium",
  container: "mt-1.5 space-y-1.5",
};
</script>

<template>
  <div v-if="entry" class="space-y-4 p-4" data-dms-mockup-page-inspector>
    <p class="text-dimmed text-xs">{{ t("dms.mockup.select_hint") }}</p>
    <UFormField :label="t('dms.mockup.page_title')" :ui="FIELD_UI">
      <UInput
        :model-value="displayTitle(entry.title, processI18n)"
        class="w-full"
        data-dms-mockup-page-title
        @update:model-value="setTitle"
      />
    </UFormField>
    <UFormField :label="t('dms.mockup.page_url')" :ui="FIELD_UI">
      <UInput
        v-model="url"
        class="font-label w-full"
        icon="i-ph-link"
        data-dms-mockup-page-url
        @keydown.enter.prevent="commitUrl"
        @blur="commitUrl"
      />
      <p v-if="isUrlRefused" class="text-error text-xs">
        {{ t("dms.mockup.page_url_invalid") }}
      </p>
    </UFormField>
    <UFormField :label="t('dms.mockup.page_icon')" :ui="FIELD_UI">
      <MockupIconInput
        :model-value="icon"
        :disabled="isExtension"
        data-dms-mockup-page-icon
        @update:model-value="setHeaderText('icon', $event)"
      />
    </UFormField>
    <UFormField :label="t('dms.mockup.page_description')" :ui="FIELD_UI">
      <UTextarea
        :model-value="displayTitle(description, processI18n)"
        :rows="2"
        autoresize
        class="w-full"
        data-dms-mockup-page-description
        @update:model-value="setHeaderText('description', $event)"
      />
    </UFormField>
    <MockupHeaderActions
      :actions="headerActions"
      :page="entry.id"
      @change="setHeaderActions"
    />
  </div>
</template>
