<script setup lang="ts">
import { computed, ref } from "vue";
import {
  choiceOf,
  choicesOf,
  confidenceLevel,
  type ImportAnalysis,
  type ImportRow,
  leftoverGroups,
  paletteGroups,
  rowConfidence,
  rowValue,
} from "../../../../utils/designImport";

/**
 * Where each value of an import lands, for the person to check and change:
 * the values placed on a DMS variable or a role, each with the import's
 * confidence and a choice of place; the palettes it brings, one line each;
 * the values it found no place for; and the values it left out, by reason.
 */
const props = defineProps<{
  analysis: ImportAnalysis;
  /** Where the import proposed each row, before the person placed any. */
  proposed: ReadonlyMap<string, string>;
  /** The rows the person placed. */
  placed: ReadonlyMap<string, string>;
  disabled: boolean;
}>();
const emit = defineEmits<{
  place: [row: string, choice: string, proposed: string];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const PAGE = 50;
const LEFTOVER_PAGE = 100;

const CONFIDENCE_COLOR = {
  high: "success",
  medium: "warning",
  low: "error",
  yours: "neutral",
} as const;

const shownUnplaced = ref(PAGE);
const isLeftoversOpen = ref(false);

function toggleLeftovers(event: Event): void {
  if (event.target instanceof HTMLDetailsElement) {
    isLeftoversOpen.value = event.target.open;
  }
}

const rows = computed(() =>
  props.analysis.proposal.rows
    .filter((row) => row.target?.kind !== "palette")
    .map((row) => ({
      row,
      choice: choiceOf(row, props.analysis.proposal.roles),
    })),
);
const placedRows = computed(() =>
  rows.value.filter(
    ({ row, choice }) => choice !== "none" || props.placed.has(row.id),
  ),
);
const unplaced = computed(() =>
  rows.value.filter(
    ({ row, choice }) => choice === "none" && !props.placed.has(row.id),
  ),
);
const palettes = computed(() => paletteGroups(props.analysis.proposal.rows));
const leftovers = computed(() =>
  leftoverGroups(props.analysis.proposal.leftovers),
);

function label(choice: string): string {
  if (choice === "none") return t(`${K}.import_choice_none`);
  const [kind = "", rest = ""] = choice.split(/:(.*)/su);
  if (kind === "role") {
    return t(`${K}.import_choice_role`, { role: t(`${K}.role_${rest}`) });
  }
  if (kind === "token") {
    return t(`${K}.import_choice_token`, {
      name: t(`${K}.import_target_${rest.replace(/[.-]/gu, "_")}`),
      path: rest,
    });
  }
  const [palette = "", step = ""] = rest.split(/\.(?=[^.]*$)/u);
  return t(`${K}.import_choice_palette`, { palette, step });
}

function proposedOf(row: ImportRow, choice: string): string {
  return props.proposed.get(row.id) ?? choice;
}

function items(row: ImportRow, choice: string) {
  return choicesOf(
    row.type,
    proposedOf(row, choice),
    props.analysis.targets,
  ).map((value) => ({ value, label: label(value) }));
}

function confidence(row: ImportRow) {
  return props.placed.has(row.id)
    ? "yours"
    : confidenceLevel(rowConfidence(row, props.analysis.proposal.roles));
}

function swatch(row: ImportRow): string | undefined {
  return row.type === "color" ? rowValue(row, "light") : undefined;
}
</script>

<template>
  <div class="flex flex-col gap-3 text-xs" data-dms-design-import-table>
    <table class="w-full table-fixed">
      <thead class="text-muted">
        <tr class="border-default border-b">
          <th class="w-[34%] py-1.5 pe-2 text-start font-medium">
            {{ t(`${K}.import_col_source`) }}
          </th>
          <th class="w-[22%] py-1.5 pe-2 text-start font-medium">
            {{ t(`${K}.import_col_value`) }}
          </th>
          <th class="py-1.5 pe-2 text-start font-medium">
            {{ t(`${K}.import_col_target`) }}
          </th>
          <th class="w-20 py-1.5 text-start font-medium">
            {{ t(`${K}.import_col_confidence`) }}
          </th>
        </tr>
      </thead>
      <tbody>
        <template
          v-for="({ row, choice }, index) in [
            ...placedRows,
            ...unplaced.slice(0, shownUnplaced),
          ]"
          :key="row.id"
        >
          <tr
            v-if="index === placedRows.length && unplaced.length > 0"
            data-dms-design-import-unplaced
          >
            <td colspan="4" class="text-muted pt-3 pb-1 font-medium">
              {{
                t(`${K}.import_unplaced`, { count: String(unplaced.length) })
              }}
            </td>
          </tr>
          <tr
            class="border-default border-b"
            :data-dms-design-import-row="row.id"
          >
            <td
              class="text-default truncate py-1.5 pe-2 font-mono"
              :title="row.id"
            >
              {{ row.id }}
            </td>
            <td class="py-1.5 pe-2">
              <span class="flex min-w-0 items-center gap-1">
                <template v-if="row.type === 'color'">
                  <span
                    v-for="scheme in ['light', 'dark'] as const"
                    :key="scheme"
                    class="ring-default size-3.5 shrink-0 rounded ring-1"
                    :style="{
                      background: rowValue(row, scheme) ?? 'transparent',
                    }"
                    :title="`${scheme} ${rowValue(row, scheme) ?? '—'}`"
                  />
                </template>
                <span class="text-muted truncate font-mono">
                  {{ rowValue(row, "light") ?? rowValue(row, "dark") }}
                </span>
              </span>
            </td>
            <td class="py-1 pe-2">
              <USelect
                :model-value="choice"
                :items="items(row, choice)"
                size="xs"
                class="w-full"
                :disabled="disabled"
                :aria-label="t(`${K}.import_col_target_of`, { source: row.id })"
                data-dms-design-import-choice
                @update:model-value="
                  emit('place', row.id, String($event), proposedOf(row, choice))
                "
              />
            </td>
            <td class="py-1.5">
              <UBadge
                size="sm"
                variant="soft"
                :color="CONFIDENCE_COLOR[confidence(row)]"
                :label="t(`${K}.import_confidence_${confidence(row)}`)"
                data-dms-design-import-confidence
              />
            </td>
          </tr>
        </template>
      </tbody>
    </table>
    <UButton
      v-if="unplaced.length > shownUnplaced"
      size="xs"
      color="neutral"
      variant="link"
      class="self-start"
      :label="
        t(`${K}.import_show_more`, {
          count: String(unplaced.length - shownUnplaced),
        })
      "
      @click="shownUnplaced += PAGE"
    />
    <section v-if="palettes.length > 0" data-dms-design-import-palettes>
      <h4 class="text-muted mb-1 font-medium">
        {{ t(`${K}.import_palettes`, { count: String(palettes.length) }) }}
      </h4>
      <ul class="flex flex-col gap-1">
        <li
          v-for="group in palettes"
          :key="group.palette"
          class="flex items-center gap-2"
          :data-dms-design-import-palette="group.palette"
        >
          <span class="text-default w-28 truncate font-mono">
            {{ group.palette }}
          </span>
          <span class="ring-default flex overflow-hidden rounded ring-1">
            <span
              v-for="step in group.rows"
              :key="step.id"
              class="h-3.5 w-2.5"
              :style="{ background: swatch(step) ?? 'transparent' }"
            />
          </span>
          <span class="text-dimmed">
            {{
              t(`${K}.import_palette_steps`, {
                count: String(group.rows.length),
              })
            }}
          </span>
        </li>
      </ul>
    </section>
    <details
      v-if="analysis.proposal.leftovers.length > 0"
      data-dms-design-import-leftovers
      @toggle="toggleLeftovers"
    >
      <summary class="text-muted cursor-pointer font-medium">
        {{
          t(`${K}.import_leftovers`, {
            count: String(analysis.proposal.leftovers.length),
          })
        }}
      </summary>
      <div v-if="isLeftoversOpen" class="mt-1.5 flex flex-col gap-2">
        <section
          v-for="group in leftovers"
          :key="group.kind"
          :data-dms-design-import-leftover-kind="group.kind"
        >
          <h5 class="text-default font-medium">
            {{ t(`${K}.import_leftover_${group.kind.replace(/-/g, "_")}`) }}
            <span class="text-dimmed">· {{ group.items.length }}</span>
          </h5>
          <ul class="mt-0.5 flex flex-col gap-0.5">
            <li
              v-for="(item, index) in group.items.slice(0, LEFTOVER_PAGE)"
              :key="index"
              class="text-muted flex gap-2"
              data-dms-design-import-leftover
            >
              <span
                class="text-default w-2/5 shrink-0 truncate font-mono"
                :title="item.source"
              >
                {{ item.source }}
                <template v-if="item.mode">· {{ item.mode }}</template>
              </span>
              <span class="min-w-0 flex-1">{{ item.reason }}</span>
            </li>
            <li v-if="group.items.length > LEFTOVER_PAGE" class="text-dimmed">
              {{
                t(`${K}.import_more`, {
                  count: String(group.items.length - LEFTOVER_PAGE),
                })
              }}
            </li>
          </ul>
        </section>
      </div>
    </details>
  </div>
</template>
