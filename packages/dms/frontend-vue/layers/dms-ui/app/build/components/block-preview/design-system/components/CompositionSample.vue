<script setup lang="ts">
import { atomMarker } from "../../../../atoms/marker";
import { computed, ref } from "vue";

defineProps<{
  /**
   * A molecule or an organism of the Components canvas, drawn by the atoms its
   * DMS component renders, in the project's theme, so a change to an atom
   * shows here at once. `KpiCard` and `DmsRecordCard` are the real components
   * with static content; the table view, the form, the toolbar, the period
   * selector and the chart card are put together from the atoms their
   * components use, since the real ones need a data source or a page.
   */
  id: string;
}>();
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);

const period = ref("30");
const periods = computed(() =>
  ["7", "30", "90"].map((value) => ({ value, label: s(`period_${value}`) })),
);
const tabs = computed(() =>
  ["all", "active", "late"].map((value) => ({
    value,
    label: s(`tab_${value}`),
  })),
);
const columns = computed(() => [
  { accessorKey: "client", header: s("col_client") },
  { accessorKey: "status", header: s("col_status") },
  { accessorKey: "total", header: s("col_total") },
  { id: "actions", header: "" },
]);
interface SampleRow {
  client: string;
  status: "success" | "warning" | "neutral";
  total: string;
}
const rows: SampleRow[] = [
  { client: "Atelier Brun", status: "success", total: "1 240 €" },
  { client: "Maison Lefèvre", status: "warning", total: "2 015 €" },
  { client: "Céramiques Roux", status: "neutral", total: "860 €" },
];
const kpis = [
  { key: "revenue", icon: "i-ph-currency-eur", value: 18420, delta: 0.12 },
  { key: "orders", icon: "i-ph-shopping-bag", value: 312, delta: -0.04 },
];
const bars = [38, 52, 44, 68, 61, 74, 58, 82, 77, 90];
const record = { title: "Atelier Brun", subtitle: "CUS-0142" };
</script>

<template>
  <div
    v-if="id === 'search_toolbar'"
    class="flex items-center gap-2"
    data-dms-composition-sample
  >
    <UInput
      v-bind="atomMarker({ input: 'search' })"
      class="min-w-0 flex-1"
      icon="i-ph-magnifying-glass"
      :placeholder="s('search')"
    />
    <UButton
      v-bind="atomMarker({ button: 'neutral-outline' })"
      color="neutral"
      variant="outline"
      icon="i-ph-funnel-simple"
      :label="s('filters')"
    />
    <UButton
      v-bind="atomMarker({ button: 'primary-default' })"
      icon="i-ph-plus"
      :label="s('button_neutral')"
    />
  </div>
  <div
    v-else-if="id === 'period'"
    class="flex items-center gap-2"
    data-dms-composition-sample
  >
    <DmsSegmentedControl
      v-model="period"
      :items="periods"
      size="sm"
      :aria-label="s('period')"
    />
    <UButton
      v-bind="atomMarker({ button: 'neutral-outline' })"
      color="neutral"
      variant="outline"
      icon="i-ph-calendar-blank"
      :aria-label="s('period')"
    />
  </div>
  <UFormField
    v-else-if="id === 'form_field'"
    :label="s('field_email')"
    :hint="s('field_required')"
    :help="s('field_help')"
    data-dms-composition-sample
  >
    <UInput
      v-bind="atomMarker({ input: 'default' })"
      class="w-full"
      placeholder="contact@maison-ocre.fr"
    />
  </UFormField>
  <DmsKpiCard
    v-else-if="id === 'kpi_card'"
    page-id="design-system"
    component-id="design-composition-kpi"
    :title="s('kpi_title')"
    icon="i-ph-currency-eur"
    value-format="currency"
    :static-value="18420"
    :static-delta="0.12"
    data-dms-composition-sample
  />
  <DmsRecordCard
    v-else-if="id === 'record_card'"
    icon="i-ph-storefront"
    :title="record.title"
    :subtitle="record.subtitle"
    :badge="{ label: s('status_active'), tone: 'success' }"
    :description="s('record_description')"
    :actions="[
      { label: s('open'), color: 'neutral', variant: 'outline', size: 'sm' },
    ]"
    data-dms-composition-sample
  />
  <div
    v-else-if="id === 'table_view'"
    class="flex flex-col gap-3"
    data-dms-composition-sample
  >
    <div class="flex items-center gap-2">
      <UInput
        v-bind="atomMarker({ input: 'search' })"
        class="min-w-0 flex-1"
        icon="i-ph-magnifying-glass"
        :placeholder="s('search')"
      />
      <UButton
        v-bind="atomMarker({ button: 'neutral-outline' })"
        color="neutral"
        variant="outline"
        icon="i-ph-funnel-simple"
        :label="s('filters')"
      />
      <UButton
        v-bind="atomMarker({ button: 'primary-default' })"
        icon="i-ph-plus"
        :label="s('button_neutral')"
      />
    </div>
    <UTabs :items="tabs" :content="false" default-value="all" size="sm" />
    <UTable :data="rows" :columns="columns">
      <template #status-cell="{ row }">
        <DmsStatusPill
          :tone="row.original.status"
          dot="static"
          :label="s(`row_${row.original.status}`)"
        />
      </template>
      <template #actions-cell>
        <UButton
          v-bind="atomMarker({ button: 'neutral-ghost' })"
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-dots-three"
          :aria-label="s('open')"
        />
      </template>
    </UTable>
  </div>
  <DmsCardPanel
    v-else-if="id === 'form'"
    :title="s('form_title')"
    data-dms-composition-sample
  >
    <div class="flex flex-col gap-4">
      <UFormField :label="s('field_name')">
        <UInput
          v-bind="atomMarker({ input: 'default' })"
          class="w-full"
          model-value="Atelier Brun"
        />
      </UFormField>
      <UFormField :label="s('field_email')" :hint="s('field_required')">
        <UInput
          v-bind="atomMarker({ input: 'default' })"
          class="w-full"
          placeholder="contact@maison-ocre.fr"
        />
      </UFormField>
      <div class="flex justify-end gap-2">
        <UButton
          v-bind="atomMarker({ button: 'neutral-outline' })"
          color="neutral"
          variant="outline"
          :label="s('cancel')"
        />
        <UButton
          v-bind="atomMarker({ button: 'primary-default' })"
          :label="s('save')"
        />
      </div>
    </div>
  </DmsCardPanel>
  <div
    v-else-if="id === 'kpi_row'"
    class="flex flex-col gap-3"
    data-dms-composition-sample
  >
    <DmsSegmentedControl
      v-model="period"
      :items="periods"
      size="sm"
      class="self-end"
      :aria-label="s('period')"
    />
    <div class="grid grid-cols-2 gap-3">
      <DmsKpiCard
        v-for="kpi in kpis"
        :key="kpi.key"
        page-id="design-system"
        :component-id="`design-composition-${kpi.key}`"
        :title="s(`kpi_${kpi.key}`)"
        :icon="kpi.icon"
        :value-format="kpi.key === 'revenue' ? 'currency' : 'compact'"
        :static-value="kpi.value"
        :static-delta="kpi.delta"
      />
    </div>
  </div>
  <DmsCardPanel
    v-else-if="id === 'chart_card'"
    :title="s('chart_title')"
    data-dms-composition-sample
  >
    <div class="flex h-28 items-end gap-1.5" aria-hidden="true">
      <span
        v-for="(bar, index) in bars"
        :key="index"
        class="bg-primary/70 flex-1 rounded-t-[calc(var(--ui-radius)*0.75)]"
        :style="{ height: `${bar}%` }"
      />
    </div>
  </DmsCardPanel>
</template>
