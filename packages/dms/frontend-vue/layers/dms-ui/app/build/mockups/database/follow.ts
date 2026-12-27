import { isNotFound, type DatabaseApi } from "./api";
import { preferredSchemas, tableCount } from "./analysis";
import type {
  AnalysisProgress,
  AnalysisState,
  DatabaseConnection,
  MappingProposal,
} from "./types";

/** How long the follow waits for the project to serve the connection before it gives up. */
export const RELOAD_LIMIT_MS = 3 * 60 * 1000;
/** How long the whole follow, reload and analysis, may last before it gives up. */
export const FOLLOW_LIMIT_MS = 15 * 60 * 1000;
/**
 * How long the project may answer without loading the connection before the
 * follow asks for a restart: under `ajs project dev -w` the configuration
 * change restarts it within seconds, and without `-w` nothing does.
 */
export const RESTART_AFTER_MS = 20 * 1000;

const UNREACHABLE = "unreachable";
type Unreachable = typeof UNREACHABLE;

/** The three answers a follow derives from, each one possibly lost to a reload. */
export interface BuildAnswers {
  /** Whether the configuration declares the connection. */
  declared: boolean | Unreachable;
  /** The builder's entry for the connection, or `null` when it is not listed. */
  listed: DatabaseConnection | null | Unreachable;
  /** The connection's latest analysis, or `null` when none. */
  analysis: AnalysisState | null | Unreachable;
}

/** Why the project does not serve the connection yet: it does not answer, or it answers without having loaded it. */
export type Reload = "down" | "stale";

async function readDeclared(
  api: DatabaseApi,
  connection: string,
): Promise<boolean | Unreachable> {
  try {
    await api.wiring(connection);
    return true;
  } catch (error) {
    return isNotFound(error) ? false : UNREACHABLE;
  }
}

async function readListed(
  api: DatabaseApi,
  connection: string,
): Promise<DatabaseConnection | null | Unreachable> {
  try {
    const entries = await api.connections();
    return entries.find((entry) => entry.id === connection) ?? null;
  } catch {
    return UNREACHABLE;
  }
}

async function readAnalysis(
  api: DatabaseApi,
  connection: string,
): Promise<AnalysisState | null | Unreachable> {
  try {
    const latest = await api.latestAnalysis(connection);
    return latest.ok ? latest.data : null;
  } catch (error) {
    return isNotFound(error) ? null : UNREACHABLE;
  }
}

async function readReloadDue(api: DatabaseApi): Promise<boolean | Unreachable> {
  try {
    return (await api.reloadDue()).due;
  } catch {
    return UNREACHABLE;
  }
}

/**
 * Reads the answers a follow derives from. A request that failed counts as
 * the project reloading. While the project's `.env` changed since the running
 * project loaded it, the connection it serves is the old `.env`'s: it counts
 * as not loaded yet, and its analysis as none.
 */
export async function readBuild(
  api: DatabaseApi,
  connection: string,
): Promise<BuildAnswers> {
  const due = await readReloadDue(api);
  if (due === UNREACHABLE) {
    return {
      declared: UNREACHABLE,
      listed: UNREACHABLE,
      analysis: UNREACHABLE,
    };
  }
  if (due) {
    return {
      declared: await readDeclared(api, connection),
      listed: null,
      analysis: null,
    };
  }
  const [declared, listed, analysis] = await Promise.all([
    readDeclared(api, connection),
    readListed(api, connection),
    readAnalysis(api, connection),
  ]);
  return { declared, listed, analysis };
}

/** Why the project is reloading, when it is. */
export function reloadOf(answers: BuildAnswers): Reload | undefined {
  if (Object.values(answers).includes(UNREACHABLE)) return "down";
  return answers.declared === true && !answers.listed ? "stale" : undefined;
}

/**
 * What a follow that goes on is waiting for. `restart` is the project
 * answering without the connection, so that only a restart loads it.
 */
export type FollowProgress =
  | { kind: "reloading" }
  | { kind: "restart" }
  | { kind: "starting" }
  | ({ kind: "analysing" } & AnalysisProgress);

/** Why a follow ended without an analysis. */
export type FollowFailure =
  | { kind: "undeclared" }
  | { kind: "gave-up" }
  | { kind: "timeout" }
  | { kind: "connection"; reason: string }
  | { kind: "analysis"; reason?: string }
  | { kind: "empty" };

/** What the next step of a follow is, from what the project answered. */
export type FollowStep =
  | { kind: "wait"; progress: FollowProgress }
  | { kind: "analyse"; schemas?: string[] }
  | { kind: "done"; proposal: MappingProposal }
  | { kind: "failed"; failure: FollowFailure };

function afterReload(reload: Reload, reloadingFor: number): FollowStep {
  if (reloadingFor >= RELOAD_LIMIT_MS) {
    return { kind: "failed", failure: { kind: "gave-up" } };
  }
  const needsRestart = reload === "stale" && reloadingFor >= RESTART_AFTER_MS;
  return {
    kind: "wait",
    progress: { kind: needsRestart ? "restart" : "reloading" },
  };
}

/** What this run asked of the builder so far. The builder keeps the last analysis of a connection, so one found before any was asked for is an earlier run's. */
export interface FollowAsked {
  analysis: boolean;
  /** The analysis was started with the schemas to read. */
  schemas: boolean;
}

function afterAnalysis(
  analysis: AnalysisState,
  asked: FollowAsked,
): FollowStep {
  if (analysis.status === "running") {
    return {
      kind: "wait",
      progress: { kind: "analysing", ...analysis.progress },
    };
  }
  const { proposal } = analysis;
  if (analysis.status === "failed" || !proposal) {
    if (!asked.analysis) return { kind: "analyse" };
    return {
      kind: "failed",
      failure: { kind: "analysis", reason: analysis.error },
    };
  }
  const schemas = proposal.open.find((item) => item.kind === "schemas");
  if (schemas) {
    return asked.schemas
      ? { kind: "wait", progress: { kind: "starting" } }
      : { kind: "analyse", schemas: preferredSchemas(schemas) };
  }
  if (tableCount(proposal) === 0 && proposal.mapped.length === 0) {
    if (!asked.analysis) return { kind: "analyse" };
    return { kind: "failed", failure: { kind: "empty" } };
  }
  return { kind: "done", proposal };
}

/**
 * The next step of following a connection the project was given: wait while
 * it reloads (for a limited time), end when it does not declare the
 * connection or lists it with an error, start the analysis when none runs or
 * when the one an earlier run left failed or found nothing,
 * answer its schema question as the builder pre-checks it, wait while it
 * runs, and end with its proposal. `reloadingFor` is how long the project
 * has stood in its current {@link Reload}.
 */
export function nextStep(
  answers: BuildAnswers,
  reloadingFor: number,
  asked: FollowAsked,
): FollowStep {
  if (answers.declared === false) {
    return { kind: "failed", failure: { kind: "undeclared" } };
  }
  const reload = reloadOf(answers);
  if (reload) return afterReload(reload, reloadingFor);
  const { listed, analysis } = answers;
  if (listed && listed !== UNREACHABLE && listed.error !== undefined) {
    return {
      kind: "failed",
      failure: { kind: "connection", reason: listed.error },
    };
  }
  if (!analysis || analysis === UNREACHABLE) return { kind: "analyse" };
  return afterAnalysis(analysis, asked);
}
