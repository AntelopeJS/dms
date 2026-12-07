import { type JsonObject, JsonObjectSchema } from "../json";
import type { ActionKind, CatalogueAction, ConfirmDialog } from "./catalogue";
import { MAX_PROPOSAL_ROWS } from "./constants";

/** One action as `list_actions` hands it out. */
export type ListedAction = {
  id: string;
  label: string;
  kind: ActionKind;
  table: string;
  destructive: false;
  input: JsonObject;
  undo: "restore" | "archive" | "previousValues" | null;
  rule?: JsonObject;
  confirm?: JsonObject;
};

const ROW_IDS_SCHEMA = {
  type: "array",
  items: { type: "string" },
  minItems: 1,
  maxItems: MAX_PROPOSAL_ROWS,
  description: "The ids of the rows to act on, as the data tools read them.",
};

const FETCHED_FIELDS_SCHEMA = {
  type: "object",
  description:
    "The values of the fields the action's confirmation dialog asks for. The dialog is fetched for the rows when the action is proposed: a proposal without a required field is refused with the fields it needs.",
};

function dialogFieldsSchema(
  dialog: ConfirmDialog | undefined,
): JsonObject | undefined {
  const fields = dialog?.fields ?? [];
  if (fields.length === 0) return undefined;
  const properties: JsonObject = {};
  for (const field of fields) {
    properties[field.id] =
      field.label === undefined ? {} : { description: field.label };
  }
  return {
    type: "object",
    properties,
    required: fields
      .filter((field) => field.required === true)
      .map((field) => field.id),
    additionalProperties: false,
  };
}

function inputOf(action: CatalogueAction): JsonObject {
  const values = action.valuesSchema ?? {};
  if (action.kind === "add") {
    return {
      type: "object",
      properties: { values },
      required: ["values"],
      additionalProperties: false,
    };
  }
  if (action.kind === "edit") {
    return {
      type: "object",
      properties: {
        rowIds: ROW_IDS_SCHEMA,
        values: { ...values, required: [] },
      },
      required: ["rowIds", "values"],
      additionalProperties: false,
    };
  }
  const fields =
    action.confirm !== undefined && "from" in action.confirm
      ? FETCHED_FIELDS_SCHEMA
      : dialogFieldsSchema(action.confirm);
  return {
    type: "object",
    properties:
      fields === undefined
        ? { rowIds: ROW_IDS_SCHEMA }
        : { rowIds: ROW_IDS_SCHEMA, fields },
    required: ["rowIds"],
    additionalProperties: false,
  };
}

const UNDO_OF_KIND: Record<ActionKind, ListedAction["undo"]> = {
  add: null,
  edit: "previousValues",
  archive: "restore",
  restore: "archive",
  custom: null,
};

/** An action as `list_actions` hands it out. */
export function listedAction(action: CatalogueAction): ListedAction {
  const listed: ListedAction = {
    id: action.id,
    label: action.label,
    kind: action.kind,
    table: action.table.id,
    destructive: false,
    input: inputOf(action),
    undo: UNDO_OF_KIND[action.kind],
  };
  if (action.rule !== undefined)
    listed.rule = JsonObjectSchema.parse(action.rule);
  const dialog =
    action.confirm !== undefined && !("from" in action.confirm)
      ? action.confirm
      : undefined;
  if (dialog !== undefined) {
    const confirm: JsonObject = {};
    if (dialog.title !== undefined) confirm.title = dialog.title;
    if (dialog.description !== undefined)
      confirm.description = dialog.description;
    if (dialog.impact !== undefined)
      confirm.impact = JsonObjectSchema.array().parse(dialog.impact);
    listed.confirm = confirm;
  }
  return listed;
}
