import type { SelectMenuItem } from "@nuxt/ui";

/** Appends a separator and entry count when the route returned a subset of matches. */
export function appendTruncatedMenuFooter(
  items: SelectMenuItem[],
  total: number | undefined,
  t: (key: string, params: { shown: number; total: number }) => string,
): void {
  if (!total || total <= items.length) return;
  items.push(
    { type: "separator" },
    {
      type: "label",
      disabled: true,
      label: t("form.showing_entries", { shown: items.length, total }),
    },
  );
}
