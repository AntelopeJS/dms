<script setup lang="ts">
import { computed, ref } from "vue";
import type { BlockItemAddress } from "../../utils/blockItems";
import type { MockupBlockType } from "../../utils/mockupCatalog";
import type { MockupEdit } from "../../utils/mockupEdit";
import {
  inspectorFields,
  type MockupInspectorTab,
} from "../../utils/mockupInspector";
import {
  builtByOf,
  COMPOSITION_TYPE,
  customSectionOf,
  linkedComponentOf,
} from "../../utils/mockupComponents";
import {
  itemAt,
  itemFields,
  itemLabel,
  withItemField,
} from "../../utils/mockupItems";
import { blockName, breadcrumb } from "../../utils/mockupOutline";
import {
  CUSTOM_PAGE_SKETCH,
  sketchStateNames,
} from "../../utils/mockupSketchStates";
import {
  MOCKUP_SKETCH_TYPE,
  nodeAt,
  type MockupSpecDocument,
} from "../../utils/mockupSpec";
import { withDisplayTitles } from "../../utils/mockupTitles";
import type { MockupIssue, MockupPageState } from "../../utils/mockup";
import type { MockupPageStateEntry } from "../../utils/mockupPageStateEntry";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import MockupBuiltBy from "./MockupBuiltBy.vue";
import MockupInspectorField from "./MockupInspectorField.vue";
import MockupIssues from "./MockupIssues.vue";
import MockupPageInspector from "./MockupPageInspector.vue";
import MockupPageStatePicker from "./MockupPageStatePicker.vue";
import MockupSketchStatePicker from "./MockupSketchStatePicker.vue";

/**
 * Edit mode's right panel. Its sticky header names what is selected: the
 * block, with its breadcrumb trail under it, or with nothing selected the open
 * page. A selected block shows its visual options, Content
 * and Style, and says its data is sample data; a custom zone offers the AI or a
 * DMS block in its place, and picks the state it is drawn in when it has
 * named states; a custom section, a custom zone or a Composition drawing its
 * own tree, converts into a reusable component, and a custom zone that became
 * one names it; a Composition names the custom component that builds it on
 * the real page, and sets that link; with nothing selected, the page's own
 * settings, and the state a custom page is drawn in. A block another viewer
 * is editing says who, and changes nothing. With an item of the block's list
 * option selected, only that item's fields are offered, and an edit rewrites
 * that option with the one item changed.
 */
const props = defineProps<{
  spec: MockupSpecDocument;
  page: number;
  selection: string | undefined;
  /** The item of the selected block's list option that is selected, when one is. */
  item?: BlockItemAddress;
  catalog: ReadonlyMap<string, MockupBlockType>;
  issues: MockupIssue[];
  warnings: MockupIssue[];
  /** The state the selected sketch, or with none the custom page, is drawn in; undefined for its own `html`. */
  sketchState?: string;
  /** The page's states, and the one it is drawn in. */
  pageStates?: readonly MockupPageStateEntry[];
  pageState?: string;
  /** The name of the viewer editing the selected block, when another does: its fields are read-only. */
  lockedBy?: string;
  /** The open page as the viewer draws it. */
  drawn?: Pick<MockupPageState, "icon" | "place">;
}>();
const emit = defineEmits<{
  edit: [edit: MockupEdit, coalesceKey?: string];
  askAi: [pointer: string];
  replace: [pointer: string];
  convert: [pointer: string];
  sketchState: [pointer: string, state: string | undefined];
  pageState: [state: string | undefined];
}>();

const TABS: readonly MockupInspectorTab[] = ["content", "style"];
const DATA_GROUPS = new Set(["data", "visualization"]);

const { t } = useI18n();
const { processI18n } = useTranslation();
const tab = ref<MockupInspectorTab>("content");

/** The spec with each page's title as the reader sees it, for what names a page. */
const titled = computed(() => ({
  ...props.spec,
  pages: withDisplayTitles(props.spec.pages, (text) => processI18n(text)),
}));
const node = computed(() =>
  props.selection ? nodeAt(props.spec, props.selection) : undefined,
);
const block = computed(() => props.catalog.get(node.value?.type ?? ""));
const isSketch = computed(() => node.value?.type === MOCKUP_SKETCH_TYPE);
const section = computed(() => customSectionOf(node.value));
const component = computed(() => linkedComponentOf(node.value));
const isComposition = computed(() => node.value?.type === COMPOSITION_TYPE);
const stateNames = computed(() =>
  isSketch.value ? sketchStateNames(node.value?.options?.states) : [],
);
const pageStateNames = computed(() => {
  const page = props.spec.pages[props.page];
  return page?.custom === true && !Array.isArray(page.states)
    ? sketchStateNames(page.states)
    : [];
});
const itemValue = computed(() =>
  props.item ? itemAt(node.value, props.item) : undefined,
);
const scope = computed(() =>
  props.item && itemValue.value
    ? `${props.selection}:${props.item.option}.${props.item.index}`
    : props.selection,
);
const fields = computed(() => {
  if (!block.value) return [];
  if (props.item && itemValue.value) {
    return itemFields(block.value, props.item, itemValue.value);
  }
  return inspectorFields(block.value, tab.value);
});
const trail = computed(() => {
  if (!props.selection) return [];
  const path = breadcrumb(titled.value, props.selection, props.catalog);
  return props.item && itemValue.value
    ? [...path, itemLabel(block.value, props.item)]
    : path;
});
const title = computed(() => {
  if (!node.value) return titled.value.pages[props.page]?.title;
  return isSketch.value
    ? t("dms.mockup.sketch_title")
    : blockName(node.value, props.catalog);
});
const hasData = computed(() => {
  const type = block.value;
  if (!type) return false;
  return (
    DATA_GROUPS.has(type.meta.group ?? "") ||
    Object.values(type.config).some((option) => option.ui?.group === "data")
  );
});

function pickState(state: string | undefined): void {
  if (props.selection) emit("sketchState", props.selection, state);
}

function optionValue(key: string): JsonValue | undefined {
  const source = itemValue.value ?? node.value?.options ?? {};
  return Object.hasOwn(source, key) ? source[key] : undefined;
}

function setOption(key: string, value: JsonValue | undefined): void {
  const { selection: pointer, item } = props;
  if (!pointer) return;
  const coalesceKey = `${scope.value}:${key}`;
  if (!item || !itemValue.value) {
    emit("edit", { kind: "setOption", pointer, key, value }, coalesceKey);
    return;
  }
  const list = withItemField(node.value, item, key, value);
  if (list) {
    emit(
      "edit",
      { kind: "setOption", pointer, key: item.option, value: list },
      coalesceKey,
    );
  }
}
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto" data-dms-mockup-inspector>
    <header
      class="border-default bg-default border-b-thin sticky top-0 z-10 space-y-1 px-3 py-2"
    >
      <h2
        class="text-highlighted truncate text-sm font-semibold"
        data-dms-mockup-inspector-title
      >
        {{ title }}
      </h2>
      <p
        v-if="node && selection"
        class="text-dimmed text-2xs font-label truncate"
      >
        {{ trail.join(" › ") }}
      </p>
    </header>
    <div v-if="node && selection" class="space-y-4 p-4">
      <p
        v-if="lockedBy"
        class="bg-elevated text-default flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs"
        role="status"
        data-dms-mockup-locked
      >
        <UIcon name="i-ph-lock-simple" class="size-3.5 shrink-0" />
        {{ t("dms.mockup.locked_by", { name: lockedBy }) }}
      </p>

      <template v-if="isSketch">
        <p class="text-muted text-sm">{{ t("dms.mockup.sketch_hint") }}</p>
        <MockupSketchStatePicker
          v-if="stateNames.length"
          :names="stateNames"
          :model-value="sketchState"
          @update:model-value="pickState"
        />
        <div class="flex flex-col gap-2">
          <UButton
            color="primary"
            icon="i-ph-sparkle"
            block
            data-dms-mockup-ask-ai
            @click="emit('askAi', selection)"
          >
            {{ t("dms.mockup.ask_ai") }}
          </UButton>
          <UButton
            color="neutral"
            variant="outline"
            icon="i-ph-squares-four"
            block
            :disabled="!!lockedBy"
            data-dms-mockup-replace
            @click="emit('replace', selection)"
          >
            {{ t("dms.mockup.replace_block") }}
          </UButton>
        </div>
        <p
          v-if="component"
          class="text-muted flex items-center gap-1.5 text-xs"
          data-dms-mockup-component
        >
          <UIcon name="i-ph-cube" class="size-3.5 shrink-0" />
          {{ t("dms.mockup.component_linked", { name: component }) }}
        </p>
      </template>

      <template v-else>
        <div
          v-if="!itemValue"
          class="border-default border-thin inline-flex gap-0.5 rounded-md p-0.5"
          role="tablist"
        >
          <UButton
            v-for="entry in TABS"
            :key="entry"
            size="xs"
            color="neutral"
            role="tab"
            :variant="entry === tab ? 'soft' : 'ghost'"
            :aria-selected="entry === tab"
            :data-dms-mockup-inspector-tab="entry"
            @click="tab = entry"
          >
            {{ t(`dms.mockup.tab_${entry}`) }}
          </UButton>
        </div>
        <p v-if="!fields.length" class="text-muted text-xs">
          {{ t("dms.mockup.no_fields") }}
        </p>
        <div
          class="space-y-4"
          :class="{ 'opacity-60': lockedBy }"
          :inert="lockedBy ? true : undefined"
          :aria-disabled="lockedBy ? 'true' : undefined"
          data-dms-mockup-inspector-fields
        >
          <MockupInspectorField
            v-for="field in fields"
            :key="`${scope}:${field.key}`"
            :field="field"
            :value="optionValue(field.key)"
            @update="setOption(field.key, $event)"
          />
        </div>
        <p
          v-if="hasData && !itemValue"
          class="text-muted text-xs"
          data-dms-mockup-data-hint
        >
          {{ t("dms.mockup.data_hint") }}
        </p>
        <MockupBuiltBy
          v-if="isComposition"
          :key="selection"
          :component="builtByOf(node)"
          :disabled="!!lockedBy"
          @update="setOption"
        />
      </template>

      <UButton
        v-if="section"
        color="neutral"
        variant="outline"
        icon="i-ph-cube"
        block
        :disabled="!!lockedBy"
        data-dms-mockup-convert-open
        @click="emit('convert', selection)"
      >
        {{ t("dms.mockup.convert_component") }}
      </UButton>
    </div>

    <template v-else>
      <div v-if="pageStates?.length" class="px-4 pt-4">
        <MockupPageStatePicker
          :states="pageStates"
          :model-value="pageState"
          @update:model-value="(state) => emit('pageState', state)"
        />
      </div>
      <div v-if="pageStateNames.length" class="px-4 pt-4">
        <MockupSketchStatePicker
          :names="pageStateNames"
          :model-value="sketchState"
          @update:model-value="
            (state) => emit('sketchState', CUSTOM_PAGE_SKETCH, state)
          "
        />
      </div>
      <MockupPageInspector
        :spec="spec"
        :page="page"
        :drawn="drawn"
        @edit="(edit, key) => emit('edit', edit, key)"
      />
      <div class="px-4 pb-4">
        <MockupIssues :issues="issues" :warnings="warnings" />
      </div>
    </template>
  </div>
</template>
