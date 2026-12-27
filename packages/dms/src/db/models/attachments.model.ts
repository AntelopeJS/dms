import { createHash } from "node:crypto";
import { BasicDataModel } from "@antelopejs/interface-database-decorators";
import { stripStagingPrefix } from "@antelopejs/interface-file-storage";
import { Attachment, attachmentsTableName } from "../tables/attachments.table";

/** The id of a file's row, the same for its staged and its stored key. */
export function attachmentId(key: string, storage?: string): string {
  return createHash("sha256")
    .update(JSON.stringify([storage || "", stripStagingPrefix(key)]))
    .digest("hex");
}

export class AttachmentModel extends BasicDataModel(
  Attachment,
  attachmentsTableName,
) {}
