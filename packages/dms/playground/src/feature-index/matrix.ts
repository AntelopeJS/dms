import { FEATURE_AREAS, type PlaygroundFeature } from "./types";

const AREA = FEATURE_AREAS.matrix;
const ORDERS = "/matrix/matrix-orders";
const STOCK = "/matrix/matrix-stock";
const ROSTER = "/matrix/matrix-roster";

const feature = (
  name: string,
  api: string,
  demo: string,
): PlaygroundFeature => ({ area: AREA, feature: name, api, demo });

export const MATRIX_FEATURES: PlaygroundFeature[] = [
  feature(
    "An editable grid over a module's own routes",
    "Matrix({ fetchUrl, saveUrl, columns })",
    ORDERS,
  ),
  feature(
    "Search, sort, filter and page by the route",
    "Matrix({ capabilities, tabs, pageSize, defaultSort })",
    ORDERS,
  ),
  feature(
    "A conflict met when a cell moved since it was read",
    'Matrix({ conflicts: "detect" })',
    ORDERS,
  ),
  feature(
    "Rows read again when another user saves",
    "Matrix({ realtimeTopic }) + PublishMessage",
    ORDERS,
  ),
  feature(
    "A drawer over a row, holding a form",
    "Matrix({ rowActions: { custom } })",
    ORDERS,
  ),
  feature(
    "Changes kept until the user saves, reviewed, undone for a while",
    'Matrix({ saveMode: "staged", review, undoSeconds })',
    STOCK,
  ),
  feature(
    "A cell read-only or tinted by the route",
    "MatrixRow.$cells: { readOnly, tone }",
    STOCK,
  ),
  feature(
    "A save route reserved to those who may edit",
    "AuthUserWithPermission(Page.grid.editAction)",
    ROSTER,
  ),
  feature(
    "A column the user cannot edit",
    "columns: { editable: false }",
    ROSTER,
  ),
];
