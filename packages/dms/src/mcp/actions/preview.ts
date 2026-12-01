import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { JsonObjectSchema, JsonValueSchema } from "../json";
import type { ConfirmDialog } from "./catalogue";

const ChangeSchema = z.object({
  field: z.string(),
  label: z.string().optional(),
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
  table: z.object({ id: z.string(), location: z.string() }),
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

/** The preview as plain text, for a client that shows only an elicitation's `message`. */
export function previewText(preview: ActionPreview): string {
  const lines = [
    `Run "${preview.action.label}" (${preview.action.kind}) on ${preview.page.title ?? preview.page.path}?`,
  ];
  if (preview.rows.count > 0) {
    const names = preview.rows.named.map((row) => row.label).join(", ");
    const more = preview.rows.count - preview.rows.named.length;
    lines.push(`Rows: ${names}${more > 0 ? ` and ${more} more` : ""}.`);
  }
  for (const row of preview.diff ?? []) {
    for (const change of row.changes) {
      lines.push(
        `${row.label}: ${change.label ?? change.field} ${shown(change.before)} -> ${shown(change.after)}`,
      );
    }
  }
  if (preview.values !== undefined) {
    lines.push(`Values: ${JSON.stringify(preview.values)}`);
  }
  const { dialog } = preview;
  if (dialog?.title !== undefined) lines.push(dialog.title);
  if (dialog?.description !== undefined) lines.push(dialog.description);
  for (const impact of dialog?.impact ?? []) {
    lines.push(
      impact.count === undefined
        ? impact.label
        : `${impact.label}: ${impact.count}`,
    );
  }
  if (dialog?.confirmText !== undefined) {
    lines.push(`Type "${dialog.confirmText}" to confirm.`);
  }
  return lines.join("\n");
}
