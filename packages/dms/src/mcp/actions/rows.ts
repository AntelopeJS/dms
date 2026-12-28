import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import { ownValue } from "../../utils/own-value";
import { JsonObjectSchema } from "../json";
import type { MemberClient } from "../data/as-member";
import { DATA_PAGE_SIZE, EVERY_LANGUAGE } from "../data/constants";
import { DataRefusal } from "../data/refusal";
import type { ActionTable } from "./catalogue";
import { LIST_SCAN_ROWS, ROW_TOKEN } from "./constants";
import { reachesHidden } from "./hidden";
import { ActionRefusal } from "./refusal";

const HTTP_OK_MIN = 200;
const HTTP_OK_MAX = 299;
const HTTP_SERVER_ERROR = 500;

/** A row as the table's own routes answer it to the member. */
export type ActionRow = { [key: string]: JsonValue };

const ListSchema = z.object({ results: z.array(JsonObjectSchema) });

/** Whether a route answered with a 2xx status. */
export function isOk(status: number): boolean {
  return status >= HTTP_OK_MIN && status <= HTTP_OK_MAX;
}

/** Refuses an answer that says the server failed, not that the member cannot see a row. */
function refuseServerFailure(status: number): void {
  if (status < HTTP_SERVER_ERROR) return;
  throw new DataRefusal(
    status,
    `dms_refused:${status}`,
    "The DMS failed to read the rows, which says nothing of whether they exist: try again later.",
  );
}

const RowIdSchema = z.union([z.string(), z.number()]).transform(String);
const LabelSchema = z.string().min(1);
const TokenValueSchema = z
  .union([z.string(), z.number(), z.boolean()])
  .transform(String);

function idOf(row: ActionRow, table: ActionTable): string | undefined {
  return RowIdSchema.safeParse(ownValue(row, table.rowIdKey)).data;
}

async function scanList(
  reader: MemberClient,
  table: ActionTable,
  wanted: ReadonlyMap<string, number>,
  archived: boolean,
): Promise<Map<string, ActionRow>> {
  const found = new Map<string, ActionRow>();
  for (
    let offset = 0;
    offset < LIST_SCAN_ROWS && found.size < wanted.size;
    offset += DATA_PAGE_SIZE
  ) {
    const query = new URLSearchParams({
      offset: String(offset),
      limit: String(DATA_PAGE_SIZE),
    });
    if (archived) query.set("showArchived", "true");
    const answer = await reader.send(
      "GET",
      `${table.location}/list?${query.toString()}`,
      undefined,
      EVERY_LANGUAGE,
    );
    refuseServerFailure(answer.status);
    const page = ListSchema.safeParse(answer.body);
    if (!isOk(answer.status) || !page.success) return found;
    for (const row of page.data.results) {
      const id = idOf(row, table);
      if (id !== undefined && wanted.has(id)) found.set(id, row);
    }
    if (page.data.results.length < DATA_PAGE_SIZE) return found;
  }
  return found;
}

/**
 * The rows the member can see among `rowIds`, read through the table's `get`
 * route, or its list when the member may list rows but not open one, with
 * every language of their `@Localized` fields. A row missing from the answer
 * is one the member cannot see.
 *
 * @throws DataRefusal when the server failed to answer for a row.
 * @throws ActionRefusal when a row is read from the list, which does not answer
 * one of the `kept` fields: writing it, or undoing that write, would erase what
 * it holds.
 */
export async function readRows(
  reader: MemberClient,
  table: ActionTable,
  rowIds: readonly string[],
  archived: boolean,
  kept: readonly string[] = [],
): Promise<Map<string, ActionRow>> {
  const found = new Map<string, ActionRow>();
  const missing = new Map<string, number>();
  for (const rowId of rowIds) {
    const answer = await reader.send(
      "GET",
      `${table.location}/get?id=${encodeURIComponent(rowId)}`,
      undefined,
      EVERY_LANGUAGE,
    );
    const row = JsonObjectSchema.safeParse(answer.body);
    if (isOk(answer.status) && row.success) found.set(rowId, row.data);
    else missing.set(rowId, answer.status);
  }
  if (missing.size > 0) {
    for (const [id, row] of await scanList(reader, table, missing, archived)) {
      const unread = kept.filter((field) => table.unlisted.has(field));
      if (unread.length > 0) {
        throw new ActionRefusal(
          "unreadable_field",
          `This member cannot open row ${id}, so what ${unread.join(", ")} holds is unknown: this edit, or undoing it, would erase it.`,
        );
      }
      found.set(id, row);
      missing.delete(id);
    }
    for (const status of missing.values()) refuseServerFailure(status);
  }
  return found;
}

const LANGUAGE_TAG = /^[a-z]{2,3}(?:-[a-z0-9]+)*$/i;

/** A label field's text: its first one when the field is `@Localized`, which these rows hold by language. */
function labelText(value: JsonValue | undefined): string | undefined {
  const texts = JsonObjectSchema.safeParse(value).data;
  if (texts === undefined) return LabelSchema.safeParse(value).data;
  if (!Object.keys(texts).every((key) => LANGUAGE_TAG.test(key))) return;
  return Object.values(texts).flatMap(
    (text) => LabelSchema.safeParse(text).data ?? [],
  )[0];
}

/** The name a preview shows for a row: its label field, else its id, never a field hidden from AI. */
export function rowLabel(
  row: ActionRow | undefined,
  table: ActionTable,
  rowId: string,
): string {
  for (const key of [table.labelKey, "label", "name", "title"]) {
    if (key === undefined || row === undefined) continue;
    if (reachesHidden(key, table.hidden)) continue;
    const label = labelText(ownValue(row, key));
    if (label !== undefined) return label;
  }
  return rowId;
}

const FIELD_PLACEHOLDER = /\{(\w+)\}/g;

/**
 * A dialog's text with its `{field}` placeholders filled from `params`, as the
 * dashboard fills them, a `@Localized` field with its first text. One without
 * a value stays as written, and so does a `$` translation key.
 */
export function fillFields(text: string, params: ActionRow): string {
  if (text.startsWith("$")) return text;
  return text.replace(FIELD_PLACEHOLDER, (placeholder, name: string) => {
    const value = ownValue(params, name);
    return (
      TokenValueSchema.safeParse(value).data ?? labelText(value) ?? placeholder
    );
  });
}

function valueAt(row: ActionRow, path: string): JsonValue | undefined {
  let value: JsonValue | undefined = row;
  for (const key of path.split(".")) {
    const object = JsonObjectSchema.safeParse(value);
    value = object.success ? ownValue(object.data, key) : undefined;
  }
  return value;
}

/** A field as a token writes it, a relation as the id of its row, as the dashboard fills it. */
function tokenText(value: JsonValue | undefined): string {
  if (Array.isArray(value)) return value.map(tokenText).join(",");
  const related = JsonObjectSchema.safeParse(value).data;
  const scalar =
    related === undefined
      ? value
      : (ownValue(related, "_id") ?? ownValue(related, "id"));
  return TokenValueSchema.safeParse(scalar).data ?? "";
}

/** A path segment a URL drops, or climbs out of its parent with. */
const DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i;

function dotSegments(url: string): number {
  const [path = ""] = url.split(/[?#]/, 1);
  return path.split("/").filter((segment) => DOT_SEGMENT.test(segment)).length;
}

/**
 * A target URL with its `{{row.<field>}}` tokens filled from the row;
 * `{{row.id}}` reads the row id.
 *
 * @throws ActionRefusal when a value makes a path segment `.` or `..`, which
 * would send the request to another route than the action's.
 */
export function fillRowTokens(
  url: string,
  row: ActionRow,
  rowId: string,
): string {
  const filled = url.replace(
    new RegExp(ROW_TOKEN.source, "g"),
    (_token, path: string) => {
      if (path === "id") return encodeURIComponent(rowId);
      return encodeURIComponent(tokenText(valueAt(row, path)));
    },
  );
  if (dotSegments(filled) > dotSegments(url)) {
    throw new ActionRefusal(
      "bad_row_value",
      `The row ${rowId} holds "." or ".." in a field the action's address reads, so the action cannot run on it: a member corrects the field in the dashboard first.`,
    );
  }
  return filled;
}

/** `url` with the selection appended as `ids=`. */
export function withIds(url: string, rowIds: readonly string[]): string {
  const separator = url.includes("?") ? "&" : "?";
  const query = rowIds.map((id) => `ids=${encodeURIComponent(id)}`).join("&");
  return `${url}${separator}${query}`;
}
