import type { BlockSample } from "../../block-registry";
import { FEATURE_COLUMNS, TYPE_COLUMNS } from "./sample-columns";
import { CATEGORIES, PEOPLE, ROWS } from "./sample-rows";

const FEATURE_BODY: BlockSample = {
  options: {
    caption: "Accounts",
    fetchUrl: "fixture:rows",
    rowIdKey: "_id",
    labelKey: "name",
    columns: FEATURE_COLUMNS,
    defaultSort: { field: "mrr", desc: true },
    searchPlaceholder: "Search accounts",
    quickFilters: [
      { field: "plan", label: "Plan", icon: "i-ph-stack" },
      {
        field: "region",
        label: "Region",
        icon: "i-ph-globe-hemisphere-west",
        allLabel: "Everywhere",
      },
    ],
    tabs: [
      { id: "all", label: "All" },
      {
        id: "active",
        label: "Active",
        icon: "i-ph-check-circle",
        iconColor: "success",
        filter: { accessorKey: "status", value: "active", mode: "is" },
      },
      {
        id: "trial",
        label: "Trial",
        icon: "i-ph-hourglass-medium",
        iconColor: "info",
        filter: { accessorKey: "status", value: "trial", mode: "is" },
      },
      {
        id: "past_due",
        label: "Past due",
        icon: "i-ph-warning",
        textColor: "error",
        iconColor: "error",
        filter: { accessorKey: "status", value: "past_due", mode: "is" },
      },
    ],
    archiveMode: true,
    archivedCountLabel: "{count} archived accounts",
    rowActions: {
      add: true,
      edit: true,
      hasSelection: true,
      custom: [
        {
          label: "Send invoice",
          icon: "i-ph-paper-plane-tilt",
          target: {
            type: "api",
            url: "/api/accounts/{{row._id}}/invoice",
            method: "POST",
            successMessage: "Invoice sent",
          },
          bulk: true,
        },
        {
          label: "Open billing",
          icon: "i-ph-credit-card",
          target: { type: "external", url: "https://billing.example" },
        },
      ],
    },
    customButtons: [
      {
        label: "Import accounts",
        icon: "i-ph-upload-simple",
        variant: "outline",
        target: { type: "external", url: "https://import.example" },
      },
    ],
    footer: {
      hint: "MRR in euros",
      legend: "plan",
      summary: [
        { label: "Accounts", op: "count" },
        {
          label: "MRR",
          field: "mrr",
          op: "sum",
          format: {
            style: "currency",
            currency: "EUR",
            maximumFractionDigits: 0,
          },
        },
      ],
    },
    expandable: {
      fields: [
        { key: "contactName", label: "Contact" },
        { key: "contactRole", label: "Role" },
        { key: "region", label: "Region" },
        { key: "note", label: "Note", fullWidth: true },
      ],
      fieldsLabel: "Account details",
      defaultExpanded: "none",
    },
    displays: [{ id: "table" }, { id: "cards" }],
    card: { fields: ["plan", "status", "mrr", "renewsAt"] },
    kanban: { groupByField: "status", columnMaxHeight: "30rem" },
    grouped: {
      groupByField: "plan",
      order: "items",
      collapsible: true,
      count: true,
    },
    emptyStates: {
      firstRun: {
        title: "No accounts yet",
        description:
          "Accounts you add show up here with their plan and renewal date.",
        icon: "i-ph-buildings",
      },
    },
  },
  fixtures: { rows: ROWS },
};

const OPTIONS = FEATURE_BODY.options;

/**
 * What the mockup's Components tab draws the table with: twelve accounts with tabs, filters, sorting, selection, actions, a footer and expandable rows, one tab per display and per state, and one with a column of every data type and cell display.
 *
 * @internal
 */
export const TABLE_VIEW_SAMPLE: BlockSample = {
  ...FEATURE_BODY,
  label: "Table",
  options: { ...OPTIONS, defaultDisplay: "table" },
  variants: [
    {
      ...FEATURE_BODY,
      id: "cards",
      label: "Cards",
      options: { ...OPTIONS, defaultDisplay: "cards" },
    },
    {
      ...FEATURE_BODY,
      id: "kanban",
      label: "Kanban",
      options: { ...OPTIONS, defaultDisplay: "kanban" },
    },
    {
      ...FEATURE_BODY,
      id: "grouped",
      label: "Grouped",
      options: { ...OPTIONS, defaultDisplay: "grouped" },
    },
    {
      ...FEATURE_BODY,
      id: "load-more",
      label: "Load more",
      options: {
        ...OPTIONS,
        defaultDisplay: "table",
        pagination: "loadMore",
        pageSize: 5,
      },
    },
    {
      id: "column-types",
      label: "Column types",
      options: {
        caption: "Column types",
        fetchUrl: "fixture:rows",
        rowIdKey: "_id",
        columns: TYPE_COLUMNS,
        pageSize: 12,
      },
      fixtures: { rows: ROWS, people: PEOPLE, categories: CATEGORIES },
    },
    {
      ...FEATURE_BODY,
      id: "empty",
      label: "Empty",
      options: { ...OPTIONS, defaultDisplay: "table" },
      fixtures: { rows: [] },
    },
    {
      ...FEATURE_BODY,
      id: "loading",
      label: "Loading",
      loading: true,
      options: { ...OPTIONS, defaultDisplay: "table" },
    },
  ],
};
