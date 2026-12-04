import type {
  Column,
  ColumnPinningPosition,
  SortDirection,
  Table,
} from "@tanstack/vue-table";
import type { Data } from "../../components/table/TableRoot.vue";
import Button from "@nuxt/ui/components/Button.vue";
import DropdownMenu, {
  type DropdownMenuItem,
} from "@nuxt/ui/components/DropdownMenu.vue";
import {
  createMenuItem,
  createSeparator,
  createMenuItems,
} from "./utils/menuItemFactory";
import {
  type HeaderSortCue,
  headerSortCue,
  isDefaultSorting,
} from "../table-view/utils/sortableColumns";

import type { TableColumnContext } from "./tableColumnTypes";

const SORT_DIRECTION_ICON: ReadonlyMap<SortDirection, string> = new Map([
  ["asc", "i-ph-arrow-up"],
  ["desc", "i-ph-arrow-down"],
]);

const SORT_IDLE_ICON = "i-ph-caret-up-down";

export const buildHeaderRenderer = <T extends Data>(
  context: TableColumnContext<T>,
  label: string,
) => {
  const { config } = context;

  return ({ column, table }: { column: Column<T>; table: Table<T> }) => {
    const isPinned = column.getIsPinned();
    const isSorted = column.getIsSorted();
    const cue = headerSortCue({
      canSort: column.getCanSort(),
      sorted: isSorted,
      isDefaultSorting: isDefaultSorting(
        table.getState().sorting,
        config.defaultSort,
      ),
    });
    return createColumnHeader(context, column, label, {
      isPinned,
      isSorted,
      cue,
    });
  };
};

const createSortingMenuItems = <T extends Data>(
  context: TableColumnContext<T>,
  column: Column<T>,
): DropdownMenuItem[] => {
  const { t } = context;

  if (!column.getCanSort()) return [];

  return [
    createMenuItem(
      t("dms.table.sort_asc"),
      "i-ph-arrow-up",
      () => column.toggleSorting(false),
      { slot: "sort-asc" },
    ),
    createMenuItem(
      t("dms.table.sort_desc"),
      "i-ph-arrow-down",
      () => column.toggleSorting(true),
      { slot: "sort-desc" },
    ),
  ];
};

const createPinningMenuItem = <T extends Data>(
  context: TableColumnContext<T>,
  column: Column<T>,
  isPinned: ColumnPinningPosition,
): DropdownMenuItem => {
  const { t } = context;

  return createMenuItem(
    isPinned ? t("dms.table.unpin_column") : t("dms.table.pin_column"),
    isPinned ? "i-ph-push-pin" : "i-ph-push-pin-slash",
    () => column.pin(isPinned ? false : "left"),
  );
};

const createVisibilityMenuItem = <T extends Data>(
  context: TableColumnContext<T>,
  column: Column<T>,
): DropdownMenuItem => {
  const { t } = context;

  return createMenuItem(t("dms.table.toggle_visibility"), "i-ph-eye", () =>
    column.toggleVisibility(),
  );
};

const isRightAligned = <T extends Data>(column: Column<T>): boolean => {
  return column.columnDef.meta?.align === "right";
};

const cycleSorting = <T extends Data>(
  column: Column<T>,
  isSorted: false | SortDirection,
) => {
  if (isSorted === "desc") {
    column.clearSorting();
    return;
  }
  column.toggleSorting(isSorted === "asc", false);
};

const renderSortIcon = <T extends Data>(
  context: TableColumnContext<T>,
  cue: HeaderSortCue,
  isSorted: false | SortDirection,
  Icon: ReturnType<typeof resolveComponent>,
) => {
  const { config, t } = context;

  if (cue === "active" && isSorted) {
    return h(Icon, {
      name: SORT_DIRECTION_ICON.get(isSorted),
      class: config.ui.value.columnActiveSortIcon(),
    });
  }
  if (cue === "default" && isSorted) {
    return h(
      "span",
      {
        class: config.ui.value.sortIconBox(),
        title: t("dms.sort.default_sort"),
      },
      [
        h(Icon, {
          name: SORT_DIRECTION_ICON.get(isSorted),
          class: config.ui.value.sortDefaultIcon(),
        }),
      ],
    );
  }
  return h(Icon, {
    name: SORT_IDLE_ICON,
    class: config.ui.value.sortIdleIcon(),
  });
};

const renderSortableLabel = <T extends Data>(
  context: TableColumnContext<T>,
  column: Column<T>,
  label: string,
  sorting: {
    isSorted: false | SortDirection;
    cue: HeaderSortCue;
    Icon: ReturnType<typeof resolveComponent>;
  },
) => {
  const { config, t } = context;
  const { isSorted, cue, Icon } = sorting;

  const labelNode = h(
    "span",
    { class: config.ui.value.headLabel(), title: label },
    label,
  );
  if (cue === "none") return labelNode;
  return h(
    "button",
    {
      type: "button",
      class: config.ui.value.sortButton({
        sortActive: cue === "active",
        alignEnd: isRightAligned(column),
      }),
      onClick: () => cycleSorting(column, isSorted),
    },
    [
      labelNode,
      renderSortIcon(context, cue, isSorted, Icon),
      cue === "default" &&
        h("span", { class: "sr-only" }, t("dms.sort.default_sort")),
    ],
  );
};

const createColumnHeader = <T extends Data>(
  context: TableColumnContext<T>,
  column: Column<T>,
  label: string,
  sorting: {
    isPinned: ColumnPinningPosition;
    isSorted: false | SortDirection;
    cue: HeaderSortCue;
  },
) => {
  const { config, appConfig } = context;
  const { isPinned, isSorted, cue } = sorting;

  const Icon = resolveComponent("Icon");

  if (config.columnMenus === false) {
    return h(
      "div",
      {
        class: config.ui.value.headCellInternal({
          alignEnd: isRightAligned(column),
        }),
      },
      [renderSortableLabel(context, column, label, { isSorted, cue, Icon })],
    );
  }

  const sortingItems = createSortingMenuItems(context, column);
  const visibilityItem = createVisibilityMenuItem(context, column);
  const pinningItem = createPinningMenuItem(context, column, isPinned);

  const menuItems = createMenuItems(
    ...sortingItems,
    visibilityItem,
    createSeparator(),
    pinningItem,
  );

  return h(
    "div",
    {
      class: config.ui.value.headCellInternal({
        alignEnd: isRightAligned(column),
      }),
    },
    [
      renderSortableLabel(context, column, label, { isSorted, cue, Icon }),
      h(
        DropdownMenu,
        {
          items: menuItems,
        },
        {
          default: () =>
            h(Button, {
              id: `col-header-${column.id}`,
              icon: appConfig.ui.icons.ellipsis,
              variant: ButtonVariant.ghost,
              size: Size.tiny,
              color: Color.neutral,
              square: true,
              class: config.ui.value.colOptionsTrigger(),
            }),
          "sort-asc-trailing": () =>
            isSorted === "asc"
              ? h(Icon, {
                  name: appConfig.ui.icons.check,
                  class: config.ui.value.columnActiveSortIcon(),
                })
              : undefined,
          "sort-desc-trailing": () =>
            isSorted === "desc"
              ? h(Icon, {
                  name: appConfig.ui.icons.check,
                  class: config.ui.value.columnActiveSortIcon(),
                })
              : undefined,
        },
      ),
    ],
  );
};
