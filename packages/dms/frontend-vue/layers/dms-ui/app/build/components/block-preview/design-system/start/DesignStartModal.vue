<script setup lang="ts">
import { computed, ref } from "vue";
import type { DesignStartFlow } from "../../../../composables/block-preview/useDesignStart";
import type { DesignSystem } from "../../../../composables/block-preview/useDesignSystem";
import { useSchemeDeclarations } from "../../../../composables/block-preview/useSchemeDeclarations";
import {
  choiceOf,
  type ImportWarning,
  startId,
} from "../../../../utils/designImport";
import {
  DESIGN_SCHEMES,
  type DesignScheme,
} from "../../../../utils/designSystem";
import {
  brandName,
  densityChoice,
  radiusChoice,
} from "../../../../utils/designSystemView";
import { onlyColorMode } from "../../../../utils/colorModes";
import { selfContained } from "../../../../utils/schemeDeclarations";
import DesignSpecimenBoard from "../DesignSpecimenBoard.vue";
import DesignImportSource from "./DesignImportSource.vue";
import DesignImportTable from "./DesignImportTable.vue";

/**
 * The start screen: a starting point or an import, shown before anything is
 * written. An import is read from the files or text given, each value with
 * its place and the import's confidence, places the person can change, the
 * values it found no place for and those it left out with why, and warnings
 * of what would look wrong. The board draws the design before and after, in
 * light or dark, or in the one mode the side it draws supports; while it
 * draws after, so do the page previews. Apply writes
 * it as one entry of the design history, undone in one step.
 */
const props = defineProps<{
  flow: DesignStartFlow;
  design: DesignSystem;
  /** The canvas's scheme, which the board opens on. */
  scheme: DesignScheme;
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const { flow, design } = props;
const { start, analysis, after, status, problem, side } = flow;
const { snapshot } = design;
const boardScheme = ref<DesignScheme>(props.scheme);
const declarations = useSchemeDeclarations(() => flow.isOpen.value);

const key = computed(() =>
  start.value ? startId(start.value).replace(/-/g, "_") : "",
);
const title = computed(() =>
  t(`${K}.start_title`, {
    name: key.value ? t(`${K}.start_${key.value}`) : "",
  }),
);
const sides = computed(() =>
  (["before", "after"] as const).map((value) => ({
    value,
    label: t(`${K}.start_${value}`),
  })),
);
/** The only color mode of the side the board draws, which fixes the board in it. */
const fixedScheme = computed(() => {
  const modes =
    side.value === "before"
      ? snapshot.value?.colorModes
      : after.value?.colorModes;
  return modes && onlyColorMode(modes);
});
const fixedReason = computed(() =>
  fixedScheme.value === undefined
    ? undefined
    : t(`dms.mockup.canvas_fixed_${fixedScheme.value}`),
);
const shownScheme = computed(() => fixedScheme.value ?? boardScheme.value);
const schemes = computed(() =>
  DESIGN_SCHEMES.map((value) => ({
    value,
    icon: value === "dark" ? "i-ph-moon" : "i-ph-sun",
    label: t(`${K}.scheme_${value}`),
    disabled: fixedScheme.value !== undefined && value !== fixedScheme.value,
  })),
);
const sideModel = computed({
  get: () => side.value,
  set: (value: string | number | undefined) =>
    (side.value = value === "before" ? "before" : "after"),
});
const schemeModel = computed({
  get: () => shownScheme.value,
  set: (value: string | number | undefined) =>
    (boardScheme.value = value === "dark" ? "dark" : "light"),
});

const board = computed(() => {
  const now = snapshot.value;
  if (side.value === "before" && now) {
    return { values: now.values, colors: now.colors, document: now.document };
  }
  return after.value;
});
const drawn = computed(
  () => board.value && selfContained(declarations.value, board.value.values),
);

function warningText(warning: ImportWarning): string {
  return t(`${K}.import_warning_${warning.kind.replace(/-/g, "_")}`, {
    role: warning.role ? t(`${K}.role_${warning.role}`) : "",
    row: warning.row ?? "",
    anchor: warning.anchor ?? "",
    path: warning.path ?? "",
  });
}

const warnings = computed(() => {
  const found = analysis.value;
  if (!found) return [];
  const texts = found.warnings.map(warningText);
  if (found.unwritten.length > 0) {
    texts.push(
      t(`${K}.import_unwritten`, { count: String(found.unwritten.length) }),
    );
  }
  return texts;
});
const summary = computed(() => {
  const found = analysis.value;
  if (!found) return "";
  const { rows, roles, leftovers } = found.proposal;
  const placed = rows.filter((row) => choiceOf(row, roles) !== "none").length;
  const counts = t(`${K}.import_summary`, {
    placed: String(placed),
    unplaced: String(rows.length - placed),
    leftovers: String(leftovers.length),
  });
  const vocabulary = found.proposal.vocabulary;
  return vocabulary
    ? `${t(`${K}.import_vocabulary`, { vocabulary })} · ${counts}`
    : counts;
});
</script>

<template>
  <UModal
    v-model:open="flow.isOpen.value"
    :title="title"
    :description="t(`${K}.start_description`)"
    :content="{ 'data-dms-chrome': '' }"
    :ui="{ content: 'max-w-[min(80rem,calc(100vw-4rem))]' }"
  >
    <template #body>
      <div
        class="grid h-[min(40rem,calc(100dvh-13rem))] grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-5"
        :data-dms-design-start-modal="start ? startId(start) : ''"
      >
        <div
          class="flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto pe-1"
          data-dms-design-start-source
        >
          <p class="text-muted text-xs">{{ t(`${K}.start_keeps`) }}</p>
          <DesignImportSource
            v-if="start?.kind === 'import'"
            :format="start.format"
            :files="flow.files.value"
            :is-reading="status === 'reading'"
            @source="flow.setSource"
          />
          <p v-else-if="start" class="text-default text-sm">
            {{ t(`${K}.start_${key}_detail`) }}
          </p>
          <p
            v-if="status === 'failed'"
            class="text-error text-xs"
            role="alert"
            data-dms-design-start-problem
          >
            {{ t(`${K}.start_failed`, { error: problem ?? "" }) }}
          </p>
          <template v-if="analysis">
            <p class="text-muted text-xs" data-dms-design-import-summary>
              {{ summary }}
            </p>
            <ul
              v-if="warnings.length > 0"
              class="bg-warning/10 flex flex-col gap-1 rounded-lg p-3 text-xs"
              data-dms-design-import-warnings
            >
              <li
                v-for="(text, index) in warnings"
                :key="index"
                class="text-default flex gap-1.5"
              >
                <UIcon
                  name="i-ph-warning"
                  class="text-warning mt-0.5 size-3.5 shrink-0"
                />
                {{ text }}
              </li>
            </ul>
            <DesignImportTable
              :analysis="analysis"
              :proposed="flow.proposed.value"
              :placed="flow.mapping.value"
              :disabled="status === 'reading'"
              @place="flow.place"
            />
          </template>
        </div>
        <div class="flex min-h-0 min-w-0 flex-col gap-2">
          <div class="flex items-center gap-2">
            <DmsSegmentedControl
              v-model="sideModel"
              :items="sides"
              size="xs"
              :aria-label="t(`${K}.start_side`)"
              data-dms-design-start-side
            />
            <p
              v-if="fixedReason"
              class="text-muted ms-auto text-xs"
              data-dms-design-start-scheme-reason
            >
              {{ fixedReason }}
            </p>
            <DmsSegmentedControl
              v-model="schemeModel"
              :items="schemes"
              size="xs"
              :class="{ 'ms-auto': !fixedReason }"
              :aria-label="t(`${K}.canvas_scheme`)"
              data-dms-design-start-scheme
            />
          </div>
          <div
            class="bg-muted ring-default min-h-0 flex-1 overflow-hidden rounded-lg p-3 ring"
            data-dms-design-start-preview
          >
            <div class="w-240 origin-top-left" :style="{ zoom: 0.55 }">
              <DesignSpecimenBoard
                v-if="board && drawn"
                :values="board.values"
                :drawn="drawn"
                :scheme="shownScheme"
                :name="brandName(board.document) ?? t(`${K}.name`)"
                :vision="board.document?.vision"
                :roles="board.colors"
                :radius="radiusChoice(board.document)"
                :density="densityChoice(board.document)"
                :findings="[]"
                :focus="undefined"
                :data-dms-design-start-board="side"
              />
              <p v-else class="text-muted p-8 text-2xl">
                {{
                  t(
                    status === "reading"
                      ? `${K}.start_reading`
                      : `${K}.start_empty`,
                  )
                }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full items-center gap-2">
        <p class="text-dimmed flex-1 text-xs">
          {{ t(`${K}.start_undo_hint`) }}
        </p>
        <UButton
          color="neutral"
          variant="ghost"
          :label="t(`${K}.start_cancel`)"
          data-dms-design-start-cancel
          @click="flow.isOpen.value = false"
        />
        <UButton
          color="neutral"
          :label="t(`${K}.start_apply`)"
          :disabled="!after || status !== 'ready' || !design.isEditable.value"
          data-dms-design-start-apply
          @click="flow.apply"
        />
      </div>
    </template>
  </UModal>
</template>
