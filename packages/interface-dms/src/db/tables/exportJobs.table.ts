import {
  Field,
  Index,
  RegisterTable,
  Relation,
  Table,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "../../constants";
import type { ExportStatus } from "../../export-status";
import { User } from "../../auth/db/tables/users.table";
import { exportJobsTableName } from "../internal/table-names";

/**
 * An export job as the DMS stores it. The table has one instance per tenant, so
 * a row does not name its tenant.
 */
@RegisterTable(exportJobsTableName, TENANT_SCHEMA_NAME)
export class ExportJob extends Table {
  /** The `jobId` that `runExportJob` answers. */
  @Field("string")
  declare _id: string;

  @Index()
  @Field("date")
  declare createdAt: Date;

  /**
   * Last change of the job, its progress included. One day after it, the stale
   * export sweep drops the job and its stored file.
   */
  @Index({ crossInstance: true })
  @Field("date")
  declare updatedAt: Date;

  /** The user who started the job, the only one who can read or download it. */
  @Index()
  @Field("string")
  @Relation({ to: () => User })
  declare userId: string;

  /** Free-form identifier for the origin of the job (e.g. "table-view", "segment-owners"). */
  @Index()
  @Field("string")
  declare scope: string;

  /**
   * Opaque scope-specific payload used for ACL or display. The `context` the
   * job was started with, as JSON text: `"null"` without one.
   */
  @Field("string")
  declare json_context: string;

  /**
   * Base name of the downloaded file. The download adds the time and the
   * extension to it.
   */
  @Field("string")
  declare filename: string;

  /** Without the leading dot (`csv`). */
  @Field("string")
  declare extension: string;

  /** MIME type the file is uploaded and downloaded with. */
  @Field("string")
  declare contentType: string;

  /** Id of the delivery mode, `download` or `email`. */
  @Field("string")
  declare delivery: string;

  /** Client-side path a delivered link points to. */
  @Field("string")
  declare deliveryPath?: string;

  /** Keeps the record and its stored file after a download, until expiry. */
  @Field("boolean")
  declare retainUntilExpiry: boolean;

  /**
   * The process that runs the job, by its `lifecycle_holders` id. Missing on a
   * job an earlier version stored: it stays pending once its process stopped.
   */
  @Field("string")
  declare holderId?: string;

  @Field("string")
  declare status: ExportStatus;

  /** Percentage: at most 99 while the job runs, 100 once it completed. */
  @Field("number")
  declare progress: number;

  /**
   * Key of the file in the file storage, set once the job completed. A failed
   * job has one only when its file was uploaded before the failure.
   */
  @Field("string")
  declare resultPath?: string;

  /** Serialized `ExportJobResultSummary` returned by the generator. */
  @Field("string")
  declare json_result?: string;

  /**
   * Message of the error that failed the job. A completed job can still hold
   * one, when its server was judged stopped and then finished it, so read
   * `status` first.
   */
  @Field("string")
  declare error?: string;
}
