import { GetDataControllerMeta } from "@antelopejs/interface-data-api";
import {
  fromPlainData,
  LocalizationModifier,
  unlock,
} from "@antelopejs/interface-database-decorators";
import { fetchRowForGuard } from "../db";
import { ownValue } from "../utils/own-value";
import type { AttachmentField } from "@antelopejs/interface-dms/attachments";
import type { TableViewAttachmentSaveRequest } from "@antelopejs/interface-dms/internal/attachments";
import { parseGuardBody } from "@antelopejs/interface-dms/base/table-view/internal/guards";
import {
  getControllerLocation,
  getTableViewMetaFor,
  storedRowIdKey,
} from "@antelopejs/interface-dms/base/table-view/internal/meta";
import { DEFAULT_ROW_ID_FIELD } from "@antelopejs/interface-dms/base/table-view/options";
import { tableAttachmentFields } from "./bindings";
import { collectAttachments } from "./fields";
import { denyAttachment } from "./registry";
import { SaveComponentFiles } from "./save";
import {
  isObject,
  isString,
} from "@antelopejs/interface-dms/utils/internal/type-check";

/** A table instance read by field name, through its own fields and its modifiers' accessors. */
function isFieldHolder(row: unknown): row is Record<string, unknown> {
  return typeof row === "object" && row !== null;
}

/** Whether a route answered a row that names its id. */
function isSavedRow(result: unknown): result is { _id: unknown } {
  return typeof result === "object" && result !== null && "_id" in result;
}

async function loadDocument(
  controller: TableViewAttachmentSaveRequest["controller"],
  fields: AttachmentField[],
  id: string,
  idColumn = storedRowIdKey(controller),
) {
  const meta = GetDataControllerMeta(controller);
  const row = await fetchRowForGuard(controller, id, idColumn);
  if (!row) return undefined;
  const stored = fromPlainData(row, meta.tableClass);
  unlock(stored, LocalizationModifier, undefined, "*");
  if (!isFieldHolder(stored)) {
    throw new TypeError(`A stored ${meta.tableName} row is not an object`);
  }
  return Object.fromEntries(
    [DEFAULT_ROW_ID_FIELD, ...fields.map((field) => field.key)].map((key) => [
      key,
      stored[meta.fields[key]?.dbName || key],
    ]),
  );
}

/** Keeps the database/registry implementation out of host modules' interfaces. */
export async function SaveTableViewAttachments(
  request: TableViewAttachmentSaveRequest,
): Promise<void> {
  const { controller, route, context, params, args, mode, componentIds } =
    request;
  const fields = tableAttachmentFields(
    getTableViewMetaFor(controller),
    getControllerLocation(controller),
  );
  const documentId =
    isObject(params) && params !== null && "id" in params && isString(params.id)
      ? params.id
      : undefined;
  if (mode === "delete") {
    return deleteDocuments({ ...request, fields });
  }
  const before = documentId
    ? (await loadDocument(controller, fields, documentId)) || {}
    : {};
  return SaveComponentFiles(
    {
      context,
      componentIds,
      fields,
      before,
      submitted: {
        ...Object.fromEntries(
          fields
            .filter((field) => collectAttachments([field], before).length > 0)
            .map((field) => [field.key, ownValue(before, field.key)]),
        ),
        ...parseGuardBody(args[0]),
      },
    },
    async (promoted) => {
      const result = await route.func.call(
        controller,
        context,
        params,
        promoted,
        ...args.slice(1),
      );

      const id = documentId
        ? ownValue(before, DEFAULT_ROW_ID_FIELD)
        : isSavedRow(result) && result._id;
      if (!isString(id) || !id) denyAttachment();
      const document = await loadDocument(
        controller,
        fields,
        id,
        DEFAULT_ROW_ID_FIELD,
      );
      if (!document) denyAttachment();
      return { id, document, result: undefined };
    },
  );
}

interface DeleteDocumentsRequest extends TableViewAttachmentSaveRequest {
  fields: AttachmentField[];
}

async function deleteDocuments(request: DeleteDocumentsRequest) {
  const { controller, route, context, params, args, fields, componentIds } =
    request;
  const ids =
    isObject(params) && params !== null && "id" in params
      ? params.id
      : undefined;
  const deleted: unknown[] = Array.isArray(ids) ? ids : [ids];
  if (!deleted.every(isString)) {
    throw new TypeError("A delete request's parameters name no string ids");
  }
  const rows = await Promise.all(
    deleted.map((id) => loadDocument(controller, fields, id)),
  );
  const before = Object.fromEntries(
    fields.map((field) => [
      field.key,
      rows.map((row) => (row ? ownValue(row, field.key) : undefined)),
    ]),
  );
  return SaveComponentFiles(
    { context, componentIds, fields, before, submitted: {} },
    async () => {
      await route.func.call(controller, context, params, ...args);
      return { result: undefined, document: {} };
    },
  );
}
