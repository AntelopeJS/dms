/**
 * Export status enum
 */
export enum ExportStatus {
  pending = "pending",
  completed = "completed",
  failed = "failed",
}

/** One part that an export completed without. */
export interface ExportJobFailure {
  /**
   * Part of the export that failed, e.g. a contributing module id. The email
   * sent when the export is ready names it.
   */
  source: string;
  /**
   * Why the part failed. Reads as an empty text when `generate` returned
   * anything but a text.
   */
  error: string;
}

/** Result a `generate` implementation returns to report an incomplete export. */
export interface ExportJobResultSummary {
  /**
   * Whether the export completed with parts missing. A summary that names a
   * failure reads as partial, whatever this says.
   */
  partial: boolean;
  /** An entry without a text `source` is dropped when the job is read. */
  failures: ExportJobFailure[];
}
