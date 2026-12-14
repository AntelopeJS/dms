<script setup lang="ts">
interface OrderLine {
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

interface OrderEvent {
  icon: string;
  tone: string;
  title: string;
  at: string;
}

interface OrderRow {
  lines?: OrderLine[];
  events?: OrderEvent[];
}

interface OrderLinesDetailProps {
  /** The order, as `get` answered it when the row opened. */
  row: OrderRow;
  /** Id of the row. */
  rowId: string;
}

/**
 * Detail component of the "Expandable rows" demo, named by the backend
 * `expandable.component` option. With `lazyLoad`, the TableView hands it the
 * order as `get` answers it when the row opens: its lines and timeline are
 * neither grid columns nor listed fields.
 */
const props = defineProps<OrderLinesDetailProps>();

const { locale, dateTimeFormat } = useRegionalFormat();

const lines = computed(() => props.row.lines ?? []);
const events = computed(() => props.row.events ?? []);

const MINOR_UNITS_PER_MAJOR = 100;

const money = computed(() => {
  const formatter = new Intl.NumberFormat(locale.value, {
    style: "currency",
    currency: "EUR",
  });
  return {
    format: (minor: number) => formatter.format(minor / MINOR_UNITS_PER_MAJOR),
  };
});
const time = computed(() =>
  dateTimeFormat({
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }),
);

const total = computed(() =>
  lines.value.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0),
);

const columns = computed(() => [
  { accessorKey: "name", header: "Line", footer: "Total" },
  { accessorKey: "quantity", header: "Quantity" },
  {
    id: "amount",
    header: "Amount",
    footer: () => money.value.format(total.value),
    meta: {
      class: {
        td: "text-right",
        th: "text-highlighted text-right font-mono font-semibold tabular-nums",
      },
    },
  },
]);
</script>

<template>
  <div class="grid gap-6 md:grid-cols-2">
    <section class="grid min-w-0 content-start gap-2">
      <DmsEyebrowLabel :label="`Lines · ${lines.length}`" />
      <UTable
        :data="lines"
        :columns="columns"
        caption="Lines of the order"
        class="text-xs"
        :ui="{
          caption: 'sr-only',
          thead: 'sr-only',
          tbody: 'divide-muted',
          td: 'h-auto px-0 py-1.5 pe-3 text-xs text-default first:ps-0 last:pe-0',
          tfoot: 'border-default border-t',
          th: 'text-muted h-auto border-0 bg-transparent px-0 py-1.5 pe-3 font-sans text-xs font-normal tracking-normal normal-case first:ps-0 last:pe-0',
        }"
      >
        <template #name-cell="{ row }">
          <span class="text-highlighted block">{{ row.original.name }}</span>
          <span class="text-dimmed text-2xs font-mono">
            {{ row.original.sku }}
          </span>
        </template>
        <template #quantity-cell="{ row }">
          <span class="text-muted font-mono whitespace-nowrap">
            × {{ row.original.quantity }}
          </span>
        </template>
        <template #amount-cell="{ row }">
          <span class="font-mono whitespace-nowrap tabular-nums">
            {{ money.format(row.original.quantity * row.original.unitPrice) }}
          </span>
        </template>
      </UTable>
    </section>
    <section class="grid min-w-0 content-start gap-2">
      <DmsEyebrowLabel label="Timeline" />
      <div class="dms-card overflow-hidden">
        <DmsActivityItem
          v-for="event in events"
          :key="event.title"
          :icon="event.icon"
          :icon-color="event.tone"
          :title="event.title"
          :trailing="time.format(new Date(event.at))"
          :interactive="false"
        />
      </div>
    </section>
  </div>
</template>
