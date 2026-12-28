import { z } from "zod";
import type { McpProposalRequest } from "../../db";
import { evaluateRowActionRule } from "../../utils";
import type { MemberClient } from "../data/as-member";
import { type JsonObject, JsonObjectSchema } from "../json";
import { ownValue } from "../../utils/own-value";
import { canonicalJson } from "./canonical";
import {
  type CatalogueAction,
  type ConfirmDialog,
  isDestructiveDialog,
  readConfirmDialog,
} from "./catalogue";
import { MAX_PROPOSAL_ROWS, NAMED_ROWS, ROW_TOKEN } from "./constants";
import { reachesHidden, refuseHiddenFields } from "./hidden";
import {
  changesByLanguage,
  requireByLanguage,
  withOtherLanguages,
} from "./localized";
import {
  type ActionPreview,
  type PreviewChange,
  type PreviewFieldValue,
  previewDialog,
} from "./preview";
import { ActionRefusal } from "./refusal";
import {
  type ActionRow,
  fillFields,
  fillRowTokens,
  isOk,
  readRows,
  rowLabel,
  withIds,
} from "./rows";

const RowIdsSchema = z
  .array(z.string().min(1))
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length, "Row ids repeat.");

/** The `input` of `propose_action`, before it is checked against the action. */
export const InputSchema = z
  .object({
    rowIds: RowIdsSchema.optional(),
    values: JsonObjectSchema.optional(),
    fields: JsonObjectSchema.optional(),
  })
  .strict();

/** A parsed `propose_action` input. */
export type ActionInput = z.infer<typeof InputSchema>;

/** A zod error as one line the agent reads. */
export function issues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
    .join("; ");
}

/** The input's values, refused when missing, empty for an edit, writing a field hidden from AI, or holding a plain text for a `@Localized` field. */
function givenValues(
  action: CatalogueAction,
  values: JsonObject | undefined,
  partial: boolean,
): JsonObject {
  if (values === undefined)
    throw new ActionRefusal("bad_input", "input.values is required.");
  if (partial && Object.keys(values).length === 0) {
    throw new ActionRefusal(
      "bad_input",
      "input.values names no field to change.",
    );
  }
  refuseHiddenFields(Object.keys(values), action.table.hidden);
  requireByLanguage(action, values);
  return values;
}

/** `values` checked against the form's schema, which an edit holds to only for the fields it sends. */
function validValues(
  action: CatalogueAction,
  values: JsonObject,
  partial: boolean,
): JsonObject {
  if (action.valuesSchema === undefined) return values;
  const schema = z.fromJSONSchema(
    partial ? { ...action.valuesSchema, required: [] } : action.valuesSchema,
  );
  const parsed = schema.safeParse(values);
  if (!parsed.success)
    throw new ActionRefusal("bad_input", issues(parsed.error));
  return values;
}

function staticDialog(action: CatalogueAction): ConfirmDialog | undefined {
  return action.confirm !== undefined && !("from" in action.confirm)
    ? action.confirm
    : undefined;
}

/** The input's dialog field values, checked against the dialog the member would be shown, fetched one included. */
function validFields(
  dialog: ConfirmDialog | undefined,
  fields: JsonObject | undefined,
): JsonObject | undefined {
  const declared = dialog?.fields ?? [];
  const given = fields ?? {};
  const known = new Set(declared.map((field) => field.id));
  const unknown = Object.keys(given).filter((key) => !known.has(key));
  if (unknown.length > 0) {
    throw new ActionRefusal(
      "bad_input",
      `The dialog has no field ${unknown.join(", ")}.`,
    );
  }
  const missing = declared.filter(
    (field) => field.required === true && !Object.hasOwn(given, field.id),
  );
  if (missing.length > 0) {
    throw new ActionRefusal(
      "bad_input",
      `input.fields needs ${missing.map((field) => field.id).join(", ")}.`,
    );
  }
  return Object.keys(given).length === 0 ? undefined : given;
}

function fieldValuesOf(
  dialog: ConfirmDialog | undefined,
  fields: JsonObject | undefined,
): PreviewFieldValue[] | undefined {
  if (fields === undefined) return undefined;
  const labels = new Map(
    (dialog?.fields ?? []).map((field) => [field.id, field.label]),
  );
  return Object.entries(fields).map(([id, value]) => {
    const label = labels.get(id);
    return label === undefined ? { id, value } : { id, label, value };
  });
}

function rowIdsOf(input: ActionInput): string[] {
  const rowIds = input.rowIds;
  if (rowIds === undefined)
    throw new ActionRefusal("bad_input", "input.rowIds is required.");
  if (rowIds.length > MAX_PROPOSAL_ROWS) {
    throw new ActionRefusal(
      "too_many_rows",
      `A proposal acts on at most ${MAX_PROPOSAL_ROWS} rows: split the rows into several proposals.`,
    );
  }
  return rowIds;
}

/**
 * The rows among `rowIds` the member can see and the action applies to, or a
 * refusal naming the others. It also refuses to write a `@Localized` or
 * `@Encrypted` field, among those `written`, whose value the member cannot read.
 */
export async function visibleRows(
  reader: MemberClient,
  action: CatalogueAction,
  rowIds: readonly string[],
  written: readonly string[] = [],
): Promise<Map<string, ActionRow>> {
  const rows = await readRows(
    reader,
    action.table,
    rowIds,
    action.kind === "restore",
    [...new Set(written)].filter(
      (field) =>
        action.localizedFields.has(field) || action.table.encrypted.has(field),
    ),
  );
  const missing = rowIds.filter((id) => !rows.has(id));
  if (missing.length > 0) {
    throw new ActionRefusal(
      "no_row",
      `No row ${missing.join(", ")} is visible to this member in ${action.table.id}.`,
    );
  }
  if (action.rule !== undefined) {
    const { rule } = action;
    const refused = rowIds.filter(
      (id) => !evaluateRowActionRule(rule, rows.get(id) ?? {}),
    );
    if (refused.length > 0) {
      const names = refused.map((id) =>
        rowLabel(rows.get(id), action.table, id),
      );
      throw new ActionRefusal(
        "rule_refused",
        `${action.label} does not apply to ${names.join(", ")}.`,
      );
    }
  }
  return rows;
}

async function fetchedDialog(
  reader: MemberClient,
  action: CatalogueAction,
  rows: Map<string, ActionRow>,
  rowIds: readonly string[],
): Promise<ConfirmDialog | undefined> {
  if (action.confirm === undefined || !("from" in action.confirm))
    return staticDialog(action);
  const { from } = action.confirm;
  const urls = new RegExp(ROW_TOKEN.source).test(from)
    ? rowIds.map((id) => fillRowTokens(from, rows.get(id) ?? {}, id))
    : [rowIds.length > 0 ? withIds(from, rowIds) : from];
  let first: ConfirmDialog | undefined;
  for (const url of urls) {
    const answer = await reader.send("GET", url);
    const dialog = readConfirmDialog(answer.body);
    if (!isOk(answer.status) || dialog === undefined) {
      throw new ActionRefusal(
        "dry_run_failed",
        `The action's confirmation route answered ${answer.status}.`,
      );
    }
    if (dialog.blocked === true) {
      throw new ActionRefusal(
        "blocked",
        [dialog.title, dialog.description].filter(Boolean).join(" ") ||
          "The action is blocked.",
      );
    }
    if (action.kind === "custom" && isDestructiveDialog(dialog)) {
      throw new ActionRefusal(
        "destructive",
        "This action is destructive: agents cannot run it.",
      );
    }
    first ??= dialog;
  }
  return first;
}

/**
 * The dialog with its texts filled as the dashboard fills them: with the
 * fields of the one row it asks about, none hidden from AI, how many rows
 * there are unless the action takes no selection, and the dialog's `params`.
 */
function filledDialog(
  dialog: ConfirmDialog | undefined,
  action: CatalogueAction,
  rows: Map<string, ActionRow>,
): ConfirmDialog | undefined {
  if (dialog === undefined) return undefined;
  const [row = {}] = rows.size === 1 ? rows.values() : [];
  const shown = Object.entries(row).filter(
    ([field]) => !reachesHidden(field, action.table.hidden),
  );
  const params = {
    ...Object.fromEntries(shown),
    ...(action.custom?.bulk !== false && { count: rows.size }),
    ...dialog.params,
  };
  const fill = (text: string | undefined) =>
    text === undefined ? undefined : fillFields(text, params);
  return {
    ...dialog,
    title: fill(dialog.title),
    description: fill(dialog.description),
    impact: dialog.impact?.map((entry) => ({
      ...entry,
      label: fillFields(entry.label, params),
    })),
    confirmText: fill(dialog.confirmText),
    fields: dialog.fields?.map((field) => ({
      ...field,
      label: fill(field.label),
    })),
  };
}

function customRequests(
  action: CatalogueAction,
  rows: Map<string, ActionRow>,
  rowIds: readonly string[],
  fields: JsonObject | undefined,
): McpProposalRequest[] {
  const call = action.custom;
  if (call === undefined) return [];
  const body = { ...call.body, ...fields };
  const withBody = (request: McpProposalRequest): McpProposalRequest =>
    call.method === "GET" || Object.keys(body).length === 0
      ? request
      : { ...request, body };
  if (call.perRow || !call.bulk) {
    return rowIds.map((id) =>
      withBody({
        method: call.method,
        path: call.perRow
          ? fillRowTokens(call.url, rows.get(id) ?? {}, id)
          : call.url,
        rowIds: [id],
      }),
    );
  }
  return [
    withBody({
      method: call.method,
      path: withIds(call.url, rowIds),
      rowIds: [...rowIds],
    }),
  ];
}

function editDiff(
  action: CatalogueAction,
  rows: Map<string, ActionRow>,
  values: Edits,
): NonNullable<ActionPreview["diff"]> {
  return Object.entries(values).map(([rowId, after]) => {
    const row = rows.get(rowId) ?? {};
    const changes: PreviewChange[] = [];
    for (const [field, value] of Object.entries(after)) {
      const before = ownValue(row, field) ?? null;
      if (canonicalJson(before) === canonicalJson(value)) continue;
      const change: PreviewChange = { field, before, after: value };
      const label = action.fieldLabels.get(field);
      if (label !== undefined) change.label = label;
      const localized = action.localizedFields.has(field)
        ? changesByLanguage(change)
        : undefined;
      changes.push(...(localized ?? [change]));
    }
    return {
      rowId,
      label: rowLabel(rows.get(rowId), action.table, rowId),
      changes,
    };
  });
}

/** Each edited row's values before the edit, of the fields the edit writes. */
export function previousOf(rows: Map<string, ActionRow>, edits: Edits) {
  return Object.fromEntries(
    Object.entries(edits).map(([rowId, after]) => {
      const row = rows.get(rowId) ?? {};
      return [
        rowId,
        Object.fromEntries(
          Object.keys(after).map((field) => [
            field,
            ownValue(row, field) ?? null,
          ]),
        ),
      ];
    }),
  );
}

/** The values an edit writes, by row id. */
export type Edits = Record<string, JsonObject>;

/** What a proposal does, before it is stored. */
export interface Drafted {
  action: CatalogueAction;
  pageTitle?: string;
  rowIds: string[];
  rows: Map<string, ActionRow>;
  requests: McpProposalRequest[];
  dialog?: ConfirmDialog;
  values?: JsonObject;
  /** The dialog field values the action sends, with their labels. */
  fields?: PreviewFieldValue[];
  edits?: Edits;
}

/** Validates the input against the action, reads its rows and dry-runs it. */
export async function draft(
  reader: MemberClient,
  action: CatalogueAction,
  input: ActionInput,
): Promise<Omit<Drafted, "pageTitle">> {
  const { location } = action.table;
  if (action.kind === "add") {
    const values = validValues(
      action,
      givenValues(action, input.values, false),
      false,
    );
    return {
      action,
      rowIds: [],
      rows: new Map(),
      requests: [
        { method: "POST", path: `${location}/new`, body: values, rowIds: [] },
      ],
      values,
    };
  }
  const rowIds = rowIdsOf(input);
  if (action.kind === "edit") {
    const values = givenValues(action, input.values, true);
    const rows = await visibleRows(reader, action, rowIds, Object.keys(values));
    const bodies = rowIds.map((id) => {
      const body = withOtherLanguages(action, rows.get(id) ?? {}, values);
      return [id, validValues(action, body, true)] as const;
    });
    return {
      action,
      rowIds,
      rows,
      edits: Object.fromEntries(bodies),
      requests: bodies.map(([id, body]) => ({
        method: "PUT",
        path: `${location}/edit?id=${encodeURIComponent(id)}`,
        body,
        rowIds: [id],
      })),
    };
  }
  const rows = await visibleRows(reader, action, rowIds);
  const dialog = filledDialog(
    await fetchedDialog(reader, action, rows, rowIds),
    action,
    rows,
  );
  if (dialog?.blocked === true) {
    throw new ActionRefusal(
      "blocked",
      [dialog.title, dialog.description].filter(Boolean).join(" ") ||
        "The action is blocked.",
    );
  }
  const fields = validFields(dialog, input.fields);
  const requests =
    action.kind === "custom"
      ? customRequests(action, rows, rowIds, fields)
      : [
          {
            method: "PUT",
            path: withIds(`${location}/${action.kind}`, rowIds),
            body: fields,
            rowIds: [...rowIds],
          },
        ];
  const drafted: Omit<Drafted, "pageTitle"> = {
    action,
    rowIds,
    rows,
    requests,
    dialog,
  };
  const fieldValues = fieldValuesOf(dialog, fields);
  if (fieldValues !== undefined) drafted.fields = fieldValues;
  return drafted;
}

/** The preview a stored proposal answers. */
export function previewOf(
  proposalId: string,
  expiresAt: Date,
  drafted: Drafted,
  undoOf: string | undefined,
): ActionPreview {
  const { action } = drafted;
  const preview: ActionPreview = {
    code: "confirmation_required",
    proposalId,
    expiresAt: expiresAt.toISOString(),
    action: {
      id: action.id,
      label: action.label,
      kind: action.kind,
      destructive: false,
    },
    page:
      drafted.pageTitle === undefined
        ? { path: action.page }
        : { path: action.page, title: drafted.pageTitle },
    table: {
      title: action.table.title ?? drafted.pageTitle ?? action.page,
      location: action.table.location,
    },
    rows: {
      count: drafted.rowIds.length,
      named: drafted.rowIds.slice(0, NAMED_ROWS).map((id) => ({
        id,
        label: rowLabel(drafted.rows.get(id), action.table, id),
      })),
    },
  };
  if (drafted.edits !== undefined)
    preview.diff = editDiff(action, drafted.rows, drafted.edits);
  if (drafted.values !== undefined) preview.values = drafted.values;
  if (drafted.fields !== undefined) preview.fields = drafted.fields;
  const dialog = previewDialog(drafted.dialog);
  if (dialog !== undefined) preview.dialog = dialog;
  if (undoOf !== undefined) preview.undoOf = undoOf;
  return preview;
}
