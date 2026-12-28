import type { Translate } from "../createPrompt";
import type { ConnectFailure, ConnectPhase } from "./connectFlow";
import type { UrlProblem } from "./connectUrl";
import { ENGINES, type DatabaseEngine } from "./engines";
import type { FollowProgress } from "./follow";

const REASON_SEPARATOR = " ";

function withReason(message: string, reason: string | undefined): string {
  return reason ? `${message}${REASON_SEPARATOR}${reason}` : message;
}

/** What is wrong with the URL as typed, in a sentence for the form. */
export function urlProblemText(
  t: Translate,
  problem: UrlProblem,
  engine: DatabaseEngine,
): string {
  switch (problem.kind) {
    case "unreadable":
      return t("dms.mockup.new_database_url_unreadable", {
        engine: ENGINES[engine].label,
      });
    case "several-hosts":
      return t("dms.mockup.new_database_url_several_hosts");
    case "missing":
      return t(`dms.mockup.new_database_url_missing_${problem.field}`);
    case "no-database":
      return t("dms.mockup.new_database_url_no_database");
    case "no-name":
      return t("dms.mockup.new_database_url_no_name");
    case "host":
      return t("dms.mockup.new_database_url_host");
    case "port":
      return t("dms.mockup.new_database_url_port");
    case "database":
      return t("dms.mockup.new_database_url_database");
  }
}

/** Why connecting stopped, in a sentence, and the command that fixes it when there is one. */
export function connectFailureText(
  t: Translate,
  failure: ConnectFailure,
): string {
  switch (failure.kind) {
    case "unreachable":
      return withReason(
        t("dms.mockup.new_database_unreachable"),
        failure.reason,
      );
    case "cannot-read":
      return withReason(
        t("dms.mockup.new_database_cannot_read"),
        failure.reason,
      );
    case "other-engine":
      return t("dms.mockup.new_database_other_engine", {
        existing: ENGINES[failure.existing].label,
        requested: ENGINES[failure.requested].label,
      });
    case "no-driver":
      return t("dms.mockup.new_database_no_driver", {
        engine: ENGINES[failure.engine].label,
      });
    case "refused":
      return withReason(t("dms.mockup.new_database_refused"), failure.reason);
    case "request":
      return withReason(
        t("dms.mockup.new_database_request_failed"),
        failure.reason,
      );
    case "undeclared":
      return t("dms.mockup.new_database_undeclared");
    case "gave-up":
      return t("dms.mockup.new_database_gave_up");
    case "timeout":
      return t("dms.mockup.new_database_timeout");
    case "connection":
      return withReason(
        t("dms.mockup.new_database_connection_error"),
        failure.reason,
      );
    case "analysis":
      return withReason(
        t("dms.mockup.new_database_analysis_failed"),
        failure.reason,
      );
    case "empty":
      return t("dms.mockup.new_database_empty");
  }
}

function progressText(t: Translate, progress: FollowProgress): string {
  switch (progress.kind) {
    case "reloading":
      return t("dms.mockup.new_database_reloading");
    case "restart":
      return t("dms.mockup.new_database_restart");
    case "starting":
      return t("dms.mockup.new_database_starting");
    case "analysing":
      return t("dms.mockup.new_database_analysing", {
        described: String(progress.described),
        relations: String(progress.relations),
      });
  }
}

/** What the form says while connecting goes on; `undefined` when nothing is going on. */
export function busyText(
  t: Translate,
  phase: ConnectPhase,
): string | undefined {
  switch (phase.kind) {
    case "checking":
      return t("dms.mockup.new_database_checking");
    case "writing":
      return t("dms.mockup.new_database_writing");
    case "following":
      return progressText(t, phase.progress);
    default:
      return undefined;
  }
}
