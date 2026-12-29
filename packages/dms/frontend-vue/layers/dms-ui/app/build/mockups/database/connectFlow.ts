import { onScopeDispose, shallowRef, type Ref, type ShallowRef } from "vue";
import { screensOf, tableCount, type ProposedScreen } from "./analysis";
import { failureMessage, refusalText, type DatabaseApi } from "./api";
import {
  accessStep,
  connectSteps,
  connectVariables,
  managedNames,
} from "./connectSteps";
import {
  connectTarget,
  connectionUrl,
  isConnectTarget,
  type ConnectTarget,
  type UrlProblem,
} from "./connectUrl";
import { engineOfScheme, type DatabaseEngine } from "./engines";
import {
  type FollowAsked,
  FOLLOW_LIMIT_MS,
  nextStep,
  readBuild,
  reloadOf,
  type FollowFailure,
  type FollowProgress,
  type FollowStep,
  type Reload,
} from "./follow";
import type {
  ConnectionAccess,
  DatabaseAccess,
  DriverPackage,
  OpResult,
  ProjectModules,
} from "./types";

const POLL_MS = 1000;

/** Why connecting stopped. Every `reason` is the module's own sentence; none holds the URL or the password. */
export type ConnectFailure =
  | { kind: "unreachable"; reason?: string; install?: string }
  | { kind: "cannot-read"; reason?: string }
  | {
      kind: "other-engine";
      existing: DatabaseEngine;
      requested: DatabaseEngine;
    }
  | { kind: "no-driver"; engine: DatabaseEngine }
  | { kind: "refused"; reason: string }
  | { kind: "request"; reason?: string }
  | FollowFailure;

/**
 * Where connecting a new database stands: the form, the live check, the
 * access to give an account that can write, the connection written and
 * followed through the project's reload and the analysis, and the analysis
 * ready to pick screens from.
 */
export type ConnectPhase =
  | { kind: "form" }
  | { kind: "checking" }
  | { kind: "choosing"; user?: string }
  | { kind: "writing" }
  | { kind: "following"; progress: FollowProgress }
  | {
      kind: "analysed";
      connection: string;
      access: ConnectionAccess;
      tables: number;
      screens: ProposedScreen[];
    }
  | { kind: "failed"; failure: ConnectFailure };

/** What `useDatabaseConnect` offers. */
export interface DatabaseConnect {
  phase: Readonly<Ref<ConnectPhase>>;
  /**
   * Checks the URL live, writing nothing. A database the account cannot read
   * stops there. A new connection whose account can write waits in `choosing`
   * for `choose`; any other is written read-only and followed until its
   * analysis is ready or a step fails. Answers a problem with the URL as typed
   * before anything is sent. The URL is held only until it is written.
   */
  connect: (engine: DatabaseEngine, url: string) => Promise<UrlProblem | null>;
  /** Writes the connection checked in `choosing` with this access, then follows it. */
  choose: (access: ConnectionAccess) => Promise<void>;
  /** Back to the form, from any phase: the held URL is dropped. */
  reset: () => void;
}

/** What `useDatabaseConnect` takes besides the API; a test replaces the clock. */
export interface ConnectOptions {
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

type Writing =
  | { kind: "known"; dmsDatabase?: string }
  | { kind: "new"; project: ProjectModules; driver: DriverPackage };

/** A connection checked and waiting to be written: the only place the typed URL is held. */
interface Pending {
  target: ConnectTarget;
  url: string;
  writing: Writing;
  access: DatabaseAccess;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function accessFailure(access: DatabaseAccess): ConnectFailure | undefined {
  if (!access.reachable) {
    return {
      kind: "unreachable",
      reason: access.reason,
      install: access.install?.command,
    };
  }
  return access.canRead
    ? undefined
    : { kind: "cannot-read", reason: access.reason };
}

/** What one connect flow tracks while it checks, writes and follows a connection. */
interface Connector {
  api: DatabaseApi;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  phase: ShallowRef<ConnectPhase>;
  /** The run the latest `connect` or `reset` began; an answer to an earlier run changes nothing. */
  generation: number;
  pending: Pending | undefined;
  isDisposed: boolean;
}

function isCurrent(c: Connector, run: number): boolean {
  return !c.isDisposed && run === c.generation;
}

function settle(c: Connector, run: number, next: ConnectPhase): void {
  if (isCurrent(c, run)) c.phase.value = next;
}

function fail(c: Connector, run: number, failure: ConnectFailure): void {
  settle(c, run, { kind: "failed", failure });
}

/** The engine of a connection the project lists, by the name its catalog gives it: MariaDB has its own there. */
function engineListed(name: string): DatabaseEngine | undefined {
  return name === "mariadb" ? "mysql" : engineOfScheme(name);
}

async function otherEngine(
  c: Connector,
  engine: DatabaseEngine,
): Promise<DatabaseEngine | undefined> {
  try {
    for (const { engine: listed } of await c.api.connections()) {
      const existing = listed ? engineListed(listed) : undefined;
      if (existing && existing !== engine) return existing;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function checked(
  c: Connector,
  engine: DatabaseEngine,
  url: string,
): Promise<DatabaseAccess> {
  try {
    return await c.api.check(engine, url);
  } catch (error) {
    return {
      reachable: false,
      canRead: false,
      canWrite: false,
      reason: failureMessage(error),
    };
  }
}

/** Reads what the project answers, and starts the analysis, until the proposal is ready or a step fails. */
async function follow(
  c: Connector,
  run: number,
  connection: string,
  module: string,
  access: ConnectionAccess,
): Promise<void> {
  let reloading: { reload: Reload; at: number } | undefined;
  let asked: FollowAsked = { analysis: false, schemas: false };
  const startedAt = c.now();
  while (isCurrent(c, run)) {
    if (c.now() - startedAt >= FOLLOW_LIMIT_MS) {
      fail(c, run, { kind: "timeout" });
      return;
    }
    let step: FollowStep;
    try {
      const answers = await readBuild(c.api, connection);
      const reload = reloadOf(answers);
      if (!reload) reloading = undefined;
      else if (reloading?.reload !== reload) {
        reloading = { reload, at: c.now() };
      }
      step = nextStep(answers, reloading ? c.now() - reloading.at : 0, asked);
      if (step.kind === "analyse") {
        asked = {
          analysis: true,
          schemas: step.schemas !== undefined,
        };
        settle(c, run, { kind: "following", progress: { kind: "starting" } });
        const result = await c.api.analyse(connection, module, step.schemas);
        if (!result.ok) {
          fail(c, run, { kind: "refused", reason: refusalText(result.error) });
          return;
        }
      }
    } catch (error) {
      fail(c, run, { kind: "request", reason: failureMessage(error) });
      return;
    }
    if (step.kind === "failed") return fail(c, run, step.failure);
    if (step.kind === "done") {
      return settle(c, run, {
        kind: "analysed",
        connection,
        access,
        tables: tableCount(step.proposal),
        screens: screensOf(step.proposal),
      });
    }
    if (step.kind === "wait") {
      settle(c, run, { kind: "following", progress: step.progress });
    }
    await c.sleep(POLL_MS);
  }
}

/** Writes the URL of a connection the project holds, then the access, which only dms-database holds. */
async function writeKnown(
  api: DatabaseApi,
  { connection, engine, fields }: ConnectTarget,
  access: ConnectionAccess,
  dmsDatabase: string | undefined,
): Promise<OpResult<object>> {
  const result = await api.setUrl(connection, connectionUrl(engine, fields));
  return result.ok && dmsDatabase
    ? api.configure([accessStep(dmsDatabase, connection, access)], [])
    : result;
}

async function write(
  c: Connector,
  run: number,
  held: Pending,
  access: ConnectionAccess,
): Promise<void> {
  const { target, writing } = held;
  settle(c, run, { kind: "writing" });
  try {
    const result =
      writing.kind === "known"
        ? await writeKnown(c.api, target, access, writing.dmsDatabase)
        : await c.api.configure(
            connectSteps(target, access, writing.project, writing.driver),
            connectVariables(target),
          );
    if (!result.ok) {
      fail(c, run, { kind: "refused", reason: refusalText(result.error) });
      return;
    }
  } catch (error) {
    fail(c, run, { kind: "request", reason: failureMessage(error) });
    return;
  }
  void follow(
    c,
    run,
    target.connection,
    managedNames(target.connection).tablesModule,
    access,
  ).catch(() => fail(c, run, { kind: "request" }));
}

async function proceed(
  c: Connector,
  run: number,
  access: ConnectionAccess,
): Promise<void> {
  const held = c.pending;
  c.pending = undefined;
  if (held && isCurrent(c, run)) await write(c, run, held, access);
}

function isWriting(answer: Writing | ConnectFailure): answer is Writing {
  return answer.kind === "known" || answer.kind === "new";
}

/** What writing the connection needs of the project, or why it cannot be written. */
async function writingOf(
  c: Connector,
  engine: DatabaseEngine,
  connection: string,
): Promise<Writing | ConnectFailure> {
  let project: ProjectModules;
  try {
    project = await c.api.project();
  } catch (error) {
    return { kind: "request", reason: failureMessage(error) };
  }
  if (project.modules.includes(managedNames(connection).driverModule)) {
    return { kind: "known", dmsDatabase: project.dmsDatabase };
  }
  const driver = project.drivers[engine];
  return driver
    ? { kind: "new", project, driver }
    : { kind: "no-driver", engine };
}

async function prepare(
  c: Connector,
  run: number,
  target: ConnectTarget,
  url: string,
  access: DatabaseAccess,
): Promise<void> {
  const writing = await writingOf(c, target.engine, target.connection);
  if (!isCurrent(c, run)) return;
  if (!isWriting(writing)) {
    fail(c, run, writing);
    return;
  }
  c.pending = { target, url, writing, access };
  if (access.canWrite) {
    settle(c, run, { kind: "choosing", user: access.user });
    return;
  }
  await proceed(c, run, "read");
}

async function connect(
  c: Connector,
  engine: DatabaseEngine,
  typed: string,
): Promise<UrlProblem | null> {
  const url = typed.trim();
  const target = connectTarget(engine, url);
  if (!isConnectTarget(target)) return target;
  c.generation += 1;
  c.pending = undefined;
  const run = c.generation;
  c.phase.value = { kind: "checking" };
  const existing = await otherEngine(c, engine);
  if (existing) {
    fail(c, run, { kind: "other-engine", existing, requested: engine });
    return null;
  }
  const access = await checked(c, engine, url);
  const failure = accessFailure(access);
  if (failure) fail(c, run, failure);
  else if (isCurrent(c, run)) await prepare(c, run, target, url, access);
  return null;
}

/**
 * Connects a new database for a mockup, as the assistant's onboarding does:
 * the live check of the URL before anything is written, the `ConfigureProject`
 * batch with the access chosen, then the project's reload and the analysis
 * followed until its proposal is ready. The project holds one engine of
 * external connections, so a second one is refused. Ends with the scope it is
 * made in.
 */
export function useDatabaseConnect(
  api: DatabaseApi,
  options: ConnectOptions = {},
): DatabaseConnect {
  const { sleep = wait, now = Date.now } = options;
  const c: Connector = {
    api,
    sleep,
    now,
    phase: shallowRef<ConnectPhase>({ kind: "form" }),
    generation: 0,
    pending: undefined,
    isDisposed: false,
  };
  onScopeDispose(() => {
    c.isDisposed = true;
    c.pending = undefined;
  });
  return {
    phase: c.phase,
    connect: (engine, url) => connect(c, engine, url),
    choose: async (access) => {
      if (c.phase.value.kind === "choosing") {
        await proceed(c, c.generation, access);
      }
    },
    reset: () => {
      c.generation += 1;
      c.pending = undefined;
      c.phase.value = { kind: "form" };
    },
  };
}
