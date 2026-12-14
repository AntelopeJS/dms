/** One entry of the table view's menu that moves rows in or out of the table. */
export interface TableTransferItem {
  label: string;
  icon: string;
  onSelect: () => void | Promise<void>;
}

interface TableTransferMenu {
  /** Whether the table view serves the export. */
  canExport: boolean;
  /** Whether the table view serves the import, and the caller may add rows. */
  canImport: boolean;
  t: (key: string) => string;
  onExport: () => void | Promise<void>;
  onImport: () => void;
}

/**
 * The menu entries of a table view's export and import, in that order, each
 * only when the table view serves it.
 */
export function tableTransferItems({
  canExport,
  canImport,
  t,
  onExport,
  onImport,
}: TableTransferMenu): TableTransferItem[] {
  const items: TableTransferItem[] = [];
  if (canExport) {
    items.push({
      label: t("dms.button.export_data"),
      icon: "i-ph-export",
      onSelect: onExport,
    });
  }
  if (canImport) {
    items.push({
      label: t("dms.button.import_data"),
      icon: "i-ph-upload-simple",
      onSelect: onImport,
    });
  }
  return items;
}
