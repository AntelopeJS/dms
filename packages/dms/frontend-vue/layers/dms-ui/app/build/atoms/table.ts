import { EYEBROW_CLASS } from "../utils/eyebrow";

/**
 * A plain UTable reads like the DMS table (build/components/table/TableRoot.vue):
 * mono eyebrow headers on the muted band, 44px rows on hairline dividers,
 * the accent tint and a 2px accent edge on selected rows, the 2px accent
 * loading bar under the header and 18px outer gutters.
 */
export const TABLE_UI = {
  slots: {
    root: "outline-(--dms-accent-tint-strong)",
    th: `${EYEBROW_CLASS} h-9 px-3.5 py-0 first:ps-[18px] last:pe-4 bg-(--dms-bg-muted) border-b border-default text-dimmed`,
    td: "h-11 px-3.5 py-0 first:ps-[18px] last:pe-4 text-[13px] text-toned",
    tbody:
      "divide-(--ui-border-muted) [&>tr]:data-[selectable=true]:hover:bg-elevated/60 [&>tr]:data-[selectable=true]:outline-(--dms-accent-tint-strong)",
    tr: "data-[selected=true]:bg-(--dms-accent-tint) data-[selected=true]:[&>td:first-child]:shadow-[inset_2px_0_0_var(--dms-accent)]",
    separator: "hidden",
    empty: "py-11 text-[13px] text-muted",
    loading: "py-11",
  },
  variants: {
    sticky: {
      true: { thead: "bg-(--dms-bg-muted)" },
      header: { thead: "bg-(--dms-bg-muted)" },
    },
    loading: {
      true: { thead: "after:bottom-0 after:h-0.5" },
    },
  },
  compoundVariants: [
    {
      loading: true,
      loadingColor: "primary",
      class: { thead: "after:bg-(--dms-accent-fill)" },
    },
  ],
};
