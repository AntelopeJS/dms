<script setup lang="ts">
import type { TableViewCardReorder } from "#dms-ui/app/composables/table-view/types";


interface FeatureRow {
  name?: string;
  area?: string;
  owner?: string;
  votes?: number;
}

interface CustomRowAction {
  id?: string;
  label: string;
  icon?: string;
}

interface FeatureCardActions {
  canEditRow: (row: FeatureRow) => boolean;
  edit: (row: FeatureRow) => void;
  /** The custom row actions the row offers (their `rule` accepted). */
  customFor: (row: FeatureRow) => CustomRowAction[];
  /** Runs a custom row action on the row, as its grid menu entry does. */
  custom: (action: CustomRowAction, row?: FeatureRow) => void;
}

interface Props {
  row: FeatureRow;
  selected?: boolean;
  actions: FeatureCardActions;
  open: () => void;
  reorder?: TableViewCardReorder;
}

const props = defineProps<Props>();

const AREA_ICONS = new Map<string, string>([
  ["Tables", "i-ph-table"],
  ["Forms", "i-ph-textbox"],
]);

const areaIcon = computed(
  () => AREA_ICONS.get(props.row.area ?? "") ?? "i-ph-sparkle",
);

const customActions = computed(() =>
  props.actions.customFor(props.row).map((action) => ({
    label: action.label,
    icon: action.icon,
    onClick: () => props.actions.custom(action, props.row),
  })),
);

const editAction = computed(() =>
  props.actions.canEditRow(props.row)
    ? [
        {
          label: "Edit",
          icon: "i-ph-pencil-simple",
          onClick: () => props.actions.edit(props.row),
        },
      ]
    : [],
);

const cardActions = computed(() => [
  ...customActions.value,
  ...editAction.value,
]);
</script>

<template>
  <DmsRecordCard
    :icon="areaIcon"
    :title="props.row.name ?? ''"
    :subtitle="props.row.owner"
    :description="`Requested by ${props.row.votes ?? 0} users, built by ${props.row.owner}.`"
    :tags="[props.row.area ?? '']"
    :meta="`${props.row.votes ?? 0} votes`"
    :actions="cardActions"
    :selected="props.selected"
    :class="{ 'opacity-50': props.reorder?.dragging }"
    interactive
    @open="props.open()"
  >
    <template v-if="props.reorder" #aside>
      <UButton
        v-bind="props.reorder.handle"
        color="neutral"
        variant="ghost"
        icon="i-ph-dots-six-vertical"
        class="text-dimmed hover:text-highlighted size-6 shrink-0 cursor-grab justify-center rounded p-0 font-normal hover:bg-transparent disabled:cursor-not-allowed disabled:opacity-40"
        :ui="{ leadingIcon: 'size-4' }"
      />
    </template>
  </DmsRecordCard>
</template>
