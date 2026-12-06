import type { RowActionRule } from "@antelopejs/interface-dms/base/types/row-action";
import { z } from "zod";
import { type JsonObject, JsonObjectSchema } from "../json";
import { TABLE_VIEW_COMPONENT_NAME } from "../data/constants";
import type { PageLayoutSchema } from "../data/layouts";
import {
  DESTRUCTIVE_TONE,
  MAX_PROPOSAL_ROWS,
  PAGE_TOKEN,
  ROW_TOKEN,
} from "./constants";

/** The kinds of action an agent may run in v1. */
export type ActionKind = "add" | "edit" | "archive" | "restore" | "custom";

const DEFAULT_ROW_ID_KEY = "_id";
const ID_SEPARATOR = "#";
const CUSTOM_PREFIX = "custom:";

/** The words the dashboard shows on the built-in actions, which an MCP client cannot translate from a key. */
const BUILT_IN_LABELS: Record<Exclude<ActionKind, "custom">, string> = {
  add: "Add",
  edit: "Edit",
  archive: "Archive",
  restore: "Restore",
};

const RuleSchema = z.custom<RowActionRule>(
  (value) => JsonObjectSchema.safeParse(value).success,
);

const ConfirmDialogSchema = z.object({
  title: z.string().optional().catch(undefined),
  description: z.string().optional().catch(undefined),
  color: z.string().optional().catch(undefined),
  impact: z
    .array(
      z.looseObject({
        label: z.string(),
        count: z.number().optional().catch(undefined),
      }),
    )
    .optional()
    .catch(undefined),
  blocked: z.boolean().optional().catch(undefined),
  confirmText: z.string().optional().catch(undefined),
  confirmTextCaseInsensitive: z.boolean().optional().catch(undefined),
  fields: z
    .array(
      z.looseObject({
        id: z.string(),
        label: z.string().optional().catch(undefined),
        required: z.boolean().optional().catch(undefined),
        type: z.string().optional().catch(undefined),
      }),
    )
    .optional()
    .catch(undefined),
});

/** A confirmation dialog as a table view or a `confirm.from` route serves it. */
export type ConfirmDialog = z.infer<typeof ConfirmDialogSchema>;

/** Reads a served confirmation dialog, or `undefined` for anything else. */
export function readConfirmDialog(value: unknown): ConfirmDialog | undefined {
  return ConfirmDialogSchema.safeParse(value).data;
}

const ConfirmSchema = z.union([
  z.object({ from: z.string() }),
  ConfirmDialogSchema,
]);

const RowActionSchema = z.union([
  z.boolean(),
  z.looseObject({
    label: z.string().optional().catch(undefined),
    rule: RuleSchema.optional().catch(undefined),
    confirm: ConfirmSchema.optional().catch(undefined),
    isEnabled: z.boolean().optional().catch(undefined),
  }),
]);

const ApiTargetSchema = z.looseObject({
  type: z.literal("api"),
  url: z.string(),
  method: z.string().optional().catch(undefined),
  body: JsonObjectSchema.optional().catch(undefined),
});

const CustomActionSchema = z.looseObject({
  id: z.string().optional().catch(undefined),
  label: z.string(),
  target: z.looseObject({ type: z.string() }),
  confirm: ConfirmSchema.optional().catch(undefined),
  rule: RuleSchema.optional().catch(undefined),
  color: z.string().optional().catch(undefined),
  bulk: z
    .union([
      z.literal(true),
      z.looseObject({ allMatching: z.boolean().optional() }),
    ])
    .optional()
    .catch(undefined),
});

const FormFieldSchema = z.looseObject({
  id: z.string(),
  label: z.string().optional().catch(undefined),
  localized: z.boolean().optional().catch(undefined),
  fields: z.array(z.unknown()).optional().catch(undefined),
});

const FormSchema = z.looseObject({
  options: z.looseObject({
    schema: JsonObjectSchema,
    fields: z.array(FormFieldSchema).optional().catch(undefined),
  }),
});

type FormFieldEntry = z.infer<typeof FormFieldSchema>;

const TableOptionsSchema = z.looseObject({
  location: z.string(),
  caption: z.string().optional().catch(undefined),
  rowIdKey: z.string().optional().catch(undefined),
  labelKey: z.string().optional().catch(undefined),
  archiveMode: z.boolean().optional().catch(undefined),
  source: z.unknown().optional(),
  rowActions: z
    .looseObject({
      add: RowActionSchema.optional().catch(undefined),
      edit: RowActionSchema.optional().catch(undefined),
      archive: RowActionSchema.optional().catch(undefined),
      restore: RowActionSchema.optional().catch(undefined),
      showArchived: z.boolean().optional().catch(undefined),
      custom: z.array(z.unknown()).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  formComponents: z
    .looseObject({
      new: FormSchema.optional().catch(undefined),
      edit: FormSchema.optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});

type TableOptions = z.infer<typeof TableOptionsSchema>;
type ServedRowAction = z.infer<typeof RowActionSchema>;
type CustomAction = z.infer<typeof CustomActionSchema>;

/** The table an action belongs to, as the served layout describes it. */
export interface ActionTable {
  id: string;
  /** The heading the table shows; unset or empty, the table shows the page's title. */
  title?: string;
  location: string;
  rowIdKey: string;
  labelKey?: string;
}

/** What a custom action calls, as its `api` target says. */
export interface CustomCall {
  url: string;
  method: string;
  body?: JsonObject;
  /** Whether the target names row fields, so it is called once per row. */
  perRow: boolean;
  /** Whether the action takes a selection, sent as `?ids=`. */
  bulk: boolean;
}

/** One action of the catalogue, with what proposing and running it needs. */
export interface CatalogueAction {
  id: string;
  label: string;
  kind: ActionKind;
  page: string;
  table: ActionTable;
  rule?: RowActionRule;
  confirm?: ConfirmDialog | { from: string };
  /** The form's JSON Schema of the values, for add and edit. */
  valuesSchema?: JsonObject;
  /** The labels of the form's fields, by field id. */
  fieldLabels: ReadonlyMap<string, string>;
  /** The form's `@Localized` fields, whose values are written by language. */
  localizedFields: ReadonlySet<string>;
  custom?: CustomCall;
}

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

function isGranted(action: ServedRowAction | undefined): boolean {
  if (action === undefined || action === false) return false;
  return action === true || action.isEnabled !== false;
}

function configOf(action: ServedRowAction | undefined) {
  return action === undefined || action === true || action === false
    ? undefined
    : action;
}

/** Whether a dialog marks its action destructive: an `error` tone or a text to type. */
export function isDestructiveDialog(
  dialog: ConfirmDialog | undefined,
): boolean {
  if (dialog === undefined) return false;
  return dialog.color === DESTRUCTIVE_TONE || dialog.confirmText !== undefined;
}

function isDestructiveCustom(action: CustomAction, method: string): boolean {
  if (method === "DELETE" || action.color === DESTRUCTIVE_TONE) return true;
  const confirm = action.confirm;
  return (
    confirm !== undefined &&
    !("from" in confirm) &&
    isDestructiveDialog(confirm)
  );
}

function customCallOf(action: CustomAction): CustomCall | undefined {
  const target = ApiTargetSchema.safeParse(action.target).data;
  if (target === undefined) return undefined;
  const method = (target.method ?? "POST").toUpperCase();
  if (isDestructiveCustom(action, method)) return undefined;
  if (
    action.bulk !== undefined &&
    action.bulk !== true &&
    action.bulk.allMatching === true
  ) {
    return undefined;
  }
  const from =
    action.confirm !== undefined && "from" in action.confirm
      ? action.confirm.from
      : "";
  if (PAGE_TOKEN.test(target.url) || PAGE_TOKEN.test(from)) return undefined;
  const call: CustomCall = {
    url: target.url,
    method,
    perRow: new RegExp(ROW_TOKEN.source).test(target.url),
    bulk: action.bulk !== undefined,
  };
  if (target.body !== undefined) call.body = target.body;
  return call;
}

/** A form's fields, those of its groups included. */
function formFieldsOf(
  entries: readonly unknown[] | undefined,
): FormFieldEntry[] {
  return (entries ?? []).flatMap((entry) => {
    const field = FormFieldSchema.safeParse(entry).data;
    if (field === undefined) return [];
    return field.fields === undefined ? [field] : formFieldsOf(field.fields);
  });
}

function labelsOf(fields: readonly FormFieldEntry[]) {
  return new Map(
    fields.flatMap((field) =>
      field.label === undefined ? [] : [[field.id, field.label] as const],
    ),
  );
}

function localizedOf(fields: readonly FormFieldEntry[]): Set<string> {
  return new Set(
    fields.flatMap((field) => (field.localized === true ? [field.id] : [])),
  );
}

function tableOf(tableId: string, options: TableOptions): ActionTable {
  const table: ActionTable = {
    id: tableId,
    location: options.location,
    rowIdKey: options.rowIdKey ?? DEFAULT_ROW_ID_KEY,
  };
  if (options.labelKey !== undefined) table.labelKey = options.labelKey;
  if (options.caption !== undefined && options.caption !== "")
    table.title = options.caption;
  return table;
}

interface TableContext {
  page: string;
  table: ActionTable;
}

function idOf(context: TableContext, suffix: string): string {
  return [context.page, context.table.id, suffix].join(ID_SEPARATOR);
}

function builtInAction(
  context: TableContext,
  kind: Exclude<ActionKind, "custom">,
  served: ServedRowAction | undefined,
  form?: z.infer<typeof FormSchema>,
): CatalogueAction {
  const config = configOf(served);
  const fields = formFieldsOf(form?.options.fields);
  const action: CatalogueAction = {
    id: idOf(context, kind),
    label: config?.label ?? BUILT_IN_LABELS[kind],
    kind,
    page: context.page,
    table: context.table,
    fieldLabels: labelsOf(fields),
    localizedFields: localizedOf(fields),
  };
  if (form !== undefined) action.valuesSchema = form.options.schema;
  if (config?.rule !== undefined) action.rule = config.rule;
  if (config?.confirm !== undefined) action.confirm = config.confirm;
  return action;
}

function builtInActions(
  context: TableContext,
  options: TableOptions,
): CatalogueAction[] {
  const rowActions = options.rowActions ?? {};
  const forms = options.formComponents ?? {};
  const actions: CatalogueAction[] = [];
  if (isGranted(rowActions.add) && forms.new !== undefined) {
    actions.push(builtInAction(context, "add", rowActions.add, forms.new));
  }
  if (isGranted(rowActions.edit) && forms.edit !== undefined) {
    actions.push(builtInAction(context, "edit", rowActions.edit, forms.edit));
  }
  if (options.archiveMode !== true) return actions;
  if (isGranted(rowActions.archive)) {
    actions.push(builtInAction(context, "archive", rowActions.archive));
  }
  if (rowActions.showArchived === true && isGranted(rowActions.restore)) {
    actions.push(builtInAction(context, "restore", rowActions.restore));
  }
  return actions;
}

function customActions(
  context: TableContext,
  options: TableOptions,
): CatalogueAction[] {
  const actions: CatalogueAction[] = [];
  for (const [index, entry] of (options.rowActions?.custom ?? []).entries()) {
    const custom = CustomActionSchema.safeParse(entry).data;
    if (custom === undefined) continue;
    const call = customCallOf(custom);
    if (call === undefined) continue;
    const action: CatalogueAction = {
      id: idOf(context, `${CUSTOM_PREFIX}${custom.id ?? String(index)}`),
      label: custom.label,
      kind: "custom",
      page: context.page,
      table: context.table,
      fieldLabels: new Map(),
      localizedFields: new Set(),
      custom: call,
    };
    if (custom.rule !== undefined) action.rule = custom.rule;
    if (custom.confirm !== undefined) action.confirm = custom.confirm;
    actions.push(action);
  }
  return actions;
}

function tableActions(
  page: string,
  tableId: string,
  options: TableOptions,
): CatalogueAction[] {
  if (options.source !== undefined) return [];
  const context = { page, table: tableOf(tableId, options) };
  return [
    ...builtInActions(context, options),
    ...customActions(context, options),
  ];
}

const ChildSchema = z.object({ id: z.string(), component: z.unknown() });
const ComponentSchema = z.looseObject({
  componentName: z.unknown(),
  options: z.unknown(),
  children: z.unknown(),
});

function collect(
  page: string,
  id: string,
  component: z.infer<typeof ComponentSchema>,
  actions: CatalogueAction[],
): void {
  if (component.componentName === TABLE_VIEW_COMPONENT_NAME) {
    const options = TableOptionsSchema.safeParse(component.options);
    if (options.success) actions.push(...tableActions(page, id, options.data));
  }
  const children = z.array(ChildSchema).safeParse(component.children);
  if (!children.success) return;
  for (const child of children.data) {
    const nested = ComponentSchema.safeParse(child.component);
    if (nested.success)
      collect(page, `${id}.${child.id}`, nested.data, actions);
  }
}

/**
 * The v1 actions of a page layout served to the member: built-in add, edit,
 * archive and restore their table grants, and custom row actions with an
 * `api` target that are not destructive, take no `allMatching` selection and
 * read nothing from the page's URL. The layout route has already left out
 * every action the member lacks.
 */
export function catalogueOf(
  page: string,
  layout: z.infer<typeof PageLayoutSchema>,
): CatalogueAction[] {
  const actions: CatalogueAction[] = [];
  for (const [id, entry] of Object.entries(layout.components)) {
    const component = ComponentSchema.safeParse(entry);
    if (component.success) collect(page, id, component.data, actions);
  }
  return actions;
}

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
