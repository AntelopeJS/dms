import type { JsonValue } from "../../json";
import type { BlockSample } from "../block-registry";

const MATRIX_STORES = [
  ["Lyon", "South", 12, 8, 5, 9],
  ["Nantes", "West", 4, 10, 7, 6],
  ["Lille", "North", 9, 3, 11, 2],
  ["Bordeaux", "West", 7, 7, 3, 8],
  ["Strasbourg", "East", 5, 12, 9, 4],
  ["Marseille", "South", 10, 6, 2, 11],
  ["Toulouse", "South", 8, 9, 6, 7],
] as const;

const MATRIX_NOT_STOCKED = new Set(["Lille/size43", "Marseille/size42"]);

function matrixCells(
  store: string,
  sizes: { [column: string]: number },
): { [column: string]: JsonValue } {
  return Object.fromEntries(
    Object.entries(sizes).flatMap(([column, quantity]) => {
      const tone =
        quantity < 4 ? "error" : quantity < 6 ? "warning" : undefined;
      const readOnly = MATRIX_NOT_STOCKED.has(`${store}/${column}`);
      return tone || readOnly
        ? [[column, { ...(tone && { tone }), ...(readOnly && { readOnly }) }]]
        : [];
    }),
  );
}

const MATRIX_ROWS: JsonValue[] = MATRIX_STORES.map(
  ([store, region, size40, size41, size42, size43], index) => {
    const cells = matrixCells(store, { size40, size41, size42, size43 });
    return {
      _id: `s${index + 1}`,
      store,
      region,
      size40,
      size41,
      size42,
      size43,
      ...(Object.keys(cells).length > 0 && { $cells: cells }),
    };
  },
);

const MATRIX_TABS: JsonValue = [
  { id: "all", label: "All stores" },
  {
    id: "south",
    label: "South",
    filter: { accessorKey: "region", value: "South", mode: "is" },
  },
  {
    id: "west",
    label: "West",
    filter: { accessorKey: "region", value: "West", mode: "is" },
  },
];

const MATRIX_OPTIONS = {
  fetchUrl: "fixture:rows",
  saveUrl: "fixture:rows",
  rowIdKey: "_id",
  labelKey: "store",
  pageSize: 5,
  defaultSort: { field: "store" },
  columns: {
    store: {
      name: "Store",
      size: 110,
      type: "string",
      order: 1,
      sortable: true,
      editable: false,
    },
    region: {
      name: "Region",
      size: 100,
      type: "string",
      order: 2,
      sortable: true,
      filterable: true,
      editable: false,
    },
    size40: { name: "40", size: 80, type: "number", order: 3, sortable: true },
    size41: { name: "41", size: 80, type: "number", order: 4, sortable: true },
    size42: { name: "42", size: 80, type: "number", order: 5, sortable: true },
    size43: { name: "43", size: 80, type: "number", order: 6, sortable: true },
  },
  tabs: MATRIX_TABS,
};

/** @internal */
export const MATRIX_SAMPLE: BlockSample = {
  label: "Immediate save",
  options: { ...MATRIX_OPTIONS, saveMode: "immediate" },
  fixtures: { rows: MATRIX_ROWS },
  variants: [
    {
      id: "staged",
      label: "Staged save",
      options: { ...MATRIX_OPTIONS, saveMode: "staged", review: true },
      fixtures: { rows: MATRIX_ROWS },
    },
    {
      id: "empty",
      label: "Empty",
      options: { ...MATRIX_OPTIONS, saveMode: "immediate" },
      fixtures: { rows: [] },
    },
    {
      id: "loading",
      label: "Loading",
      loading: true,
      options: { ...MATRIX_OPTIONS, saveMode: "immediate" },
      fixtures: { rows: MATRIX_ROWS },
    },
  ],
};
