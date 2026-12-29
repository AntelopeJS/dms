import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { JsonObjectSchema, JsonValueSchema } from "../json";
import type { ConfirmDialog } from "./catalogue";

const FieldValueSchema = z.object({
  id: z.string(),
  label: z.string().optional(),
  value: JsonValueSchema,
});

const ChangeSchema = z.object({
  field: z.string(),
  label: z.string().optional(),
  /** The language of a `@Localized` field this change is in: each language changed is one change. */
  language: z.string().optional(),
  before: JsonValueSchema,
  after: JsonValueSchema,
});

/**
 * What a proposal will do, as `propose_action` answers it and the
 * elicitation's `_meta` carries it: a client renders it as it likes.
 */
export const PreviewSchema = z.object({
  code: z.literal("confirmation_required"),
  proposalId: z.string(),
  expiresAt: z.string(),
  action: z.object({
    id: z.string(),
    label: z.string(),
    kind: z.enum(["add", "edit", "archive", "restore", "custom"]),
    destructive: z.literal(false),
  }),
  page: z.object({ path: z.string(), title: z.string().optional() }),
  table: z.object({ title: z.string(), location: z.string() }),
  rows: z.object({
    count: z.number(),
    named: z.array(z.object({ id: z.string(), label: z.string() })),
  }),
  diff: z
    .array(
      z.object({
        rowId: z.string(),
        label: z.string(),
        changes: z.array(ChangeSchema),
      }),
    )
    .optional(),
  values: JsonObjectSchema.optional(),
  fields: z.array(FieldValueSchema).optional(),
  dialog: z
    .object({
      title: z.string().optional(),
      description: z.string().optional(),
      impact: z
        .array(z.object({ label: z.string(), count: z.number().optional() }))
        .optional(),
      confirmText: z.string().optional(),
      confirmTextCaseInsensitive: z.boolean().optional(),
      tone: z.string().optional(),
    })
    .optional(),
  undoOf: z.string().optional(),
});

/** One field an edit changes on one row. */
export type PreviewChange = z.infer<typeof ChangeSchema>;

/** One value the agent chose for a field of the action's dialog, which the action sends. */
export type PreviewFieldValue = z.infer<typeof FieldValueSchema>;

/** A proposal's preview; see {@link PreviewSchema}. */
export type ActionPreview = z.infer<typeof PreviewSchema>;

/** The dialog part of a preview, from a served dialog. */
export function previewDialog(
  dialog: ConfirmDialog | undefined,
): ActionPreview["dialog"] {
  if (dialog === undefined) return undefined;
  const shown: NonNullable<ActionPreview["dialog"]> = {};
  if (dialog.title !== undefined) shown.title = dialog.title;
  if (dialog.description !== undefined) shown.description = dialog.description;
  if (dialog.impact !== undefined) {
    shown.impact = dialog.impact.map(({ label, count }) =>
      count === undefined ? { label } : { label, count },
    );
  }
  if (dialog.confirmText !== undefined) shown.confirmText = dialog.confirmText;
  if (dialog.confirmTextCaseInsensitive === true) {
    shown.confirmTextCaseInsensitive = true;
  }
  if (dialog.color !== undefined) shown.tone = dialog.color;
  return Object.keys(shown).length === 0 ? undefined : shown;
}

function shown(value: JsonValue): string {
  return value === null ? "(empty)" : JSON.stringify(value);
}

/** What starts a new line in a plain text, or reorders the ones it holds. */
const LINE_CONTROLS = /[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069]+/gu;

/** A label or a sentence kept on the one line it is written on. */
const onOneLine = (text: string): string => text.replace(LINE_CONTROLS, " ");

function placeOf(preview: ActionPreview): string {
  const page = preview.page.title ?? preview.page.path;
  return preview.table.title === page
    ? page
    : `${preview.table.title} (${page})`;
}

/** What the action's own dialog tells the member, one line each: its title, its description and its impact. */
export function previewDialogLines({
  dialog,
}: ActionPreview): { label: string; count?: number }[] {
  return [
    ...[dialog?.title, dialog?.description]
      .filter((text) => text !== undefined)
      .map((label) => ({ label })),
    ...(dialog?.impact ?? []),
  ].map((line) => ({ ...line, label: onOneLine(line.label) }));
}

function dialogLines(preview: ActionPreview): string[] {
  const { dialog } = preview;
  const lines = previewDialogLines(preview).map(({ label, count }) =>
    count === undefined ? label : `${label}: ${count}`,
  );
  if (dialog?.confirmText !== undefined) {
    lines.push(`Type "${dialog.confirmText}" to confirm.`);
  }
  return lines;
}

/** The preview as plain text, for a client that shows only an elicitation's `message`. */
export function previewText(preview: ActionPreview): string {
  const lines = [
    `Run "${preview.action.label}" (${preview.action.kind}) on ${placeOf(preview)}?`,
  ];
  if (preview.rows.count > 0) {
    const names = preview.rows.named.map((row) => row.label).join(", ");
    const more = preview.rows.count - preview.rows.named.length;
    lines.push(`Rows: ${names}${more > 0 ? ` and ${more} more` : ""}.`);
  }
  lines.push(...previewDetails(preview), ...dialogLines(preview));
  return lines.map(onOneLine).join("\n");
}

/** What the action writes, one line each: an edit's changes by row, an add's values and the dialog fields the agent filled in. */
export function previewDetails(preview: ActionPreview): string[] {
  const lines: string[] = [];
  for (const row of preview.diff ?? []) {
    for (const change of row.changes) {
      const language =
        change.language === undefined ? "" : ` (${change.language})`;
      lines.push(
        `${row.label}: ${change.label ?? change.field}${language} ${shown(change.before)} -> ${shown(change.after)}`,
      );
    }
  }
  if (preview.values !== undefined) {
    lines.push(`Values: ${JSON.stringify(preview.values)}`);
  }
  for (const field of preview.fields ?? []) {
    lines.push(`${field.label ?? field.id}: ${shown(field.value)}`);
  }
  return lines.map(onOneLine);
}
