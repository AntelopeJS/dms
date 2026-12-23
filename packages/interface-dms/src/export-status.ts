/**
 * Export status enum
 */
export enum ExportStatus {
  pending = "pending",
  completed = "completed",
  failed = "failed",
}

export interface ExportJobFailure {
  /** Part of the export that failed, e.g. a contributing module id. */
  source: string;
  error: string;
}

/** Result a `generate` implementation returns to report an incomplete export. */
export interface ExportJobResultSummary {
  partial: boolean;
  failures: ExportJobFailure[];
}
