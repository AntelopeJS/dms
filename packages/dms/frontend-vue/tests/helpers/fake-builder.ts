import { vi } from "vitest";
import { isObject } from "../../layers/dms-core/app/utils/type-check";
import type {
  AnalysisState,
  DatabaseAccess,
  DatabaseConnection,
  MappedRelation,
  MappingProposal,
  OpResult,
  ProjectModules,
  ProposedField,
  ProposedResource,
} from "../../layers/dms-ui/app/entries/mockups/database/types";

/** What a request is sent with, as `$authFetch` takes it. */
export interface FetchOptions {
  method?: string;
  body?: object;
  query?: Record<string, string>;
  headers?: Record<string, string>;
}

/** One request the fake builder was sent. */
export interface BuilderCall extends FetchOptions {
  path: string;
}

/** The password of the URL a test types; no test may see it anywhere but in the two requests that must carry it. */
export const PASSWORD = "s3cr3t-pw";
export const URL_TYPED = `postgres://app:${PASSWORD}@db.example.com:5432/shop`;

const ACCESS: DatabaseAccess = {
  reachable: true,
  canRead: true,
  canWrite: false,
};

const PROJECT: ProjectModules = {
  modules: ["dms", "dms-database"],
  self: "dms",
  ownDatabase: "mongodb",
  databasePins: [{ module: "mailer", provider: "mongodb" }],
  dmsDatabase: "dms-database",
  drivers: { postgres: { package: "@antelopejs/postgres", version: "^0.5.0" } },
};

/** A column, referring to `relation` when one is given. */
export const field = (column: string, relation?: string): ProposedField => ({
  column,
  ...(relation !== undefined && {
    relation: { value: relation, kind: "fact" },
  }),
});

/** A relation with its verdict and its columns. */
export const resource = (
  relation: string,
  verdict: boolean,
  kind: "fact" | "default",
  title = relation,
  fields: ProposedField[] = [field("id")],
): ProposedResource => ({
  relation,
  tableView: { value: verdict, kind },
  title: { value: title, kind },
  fields,
});

/** An analysis of a shop: two screens it proposes, a link table it keeps from a page, and one table it only asks about. */
export const PROPOSAL: MappingProposal = {
  connection: "shop",
  module: "builder-db-shop-tables",
  resources: [
    resource("orders", true, "default", "Orders", [
      field("id"),
      field("customer_id", "customers"),
      field("total"),
    ]),
    resource("order_items", false, "fact", "order_items", [
      field("order_id", "orders"),
      field("product"),
    ]),
    resource("customers", true, "default", " ", [field("id"), field("name")]),
  ],
  mapped: [],
  open: [
    {
      id: "purpose-1",
      kind: "purpose",
      options: [],
      resource: resource("audit_log", false, "default", "Audit log"),
    },
  ],
};

/** What the builder holds of a connection the project has already. */
export interface ExistingConnection {
  /** The relations its tables module maps. */
  mapped?: ProposedResource[];
  /** The proposal of its latest analysis; without one, the analysis route answers a 404. */
  proposal?: MappingProposal;
  /** Its wiring read fails, as a builder that is down does. */
  fails?: boolean;
}

/** What a fake builder answers, and what moves it from one answer to the next. */
export interface BuilderScript {
  connections?: DatabaseConnection[];
  /**
   * The connections route fails: `missing` answers the server's 404, as a
   * project without dms-assistant does; `refused` answers the module's 403
   * with its reason; `module-not-found` answers a 404 with the module's own
   * `not_found` code, as an installed module does for what it lacks.
   */
  connectionsFail?: "missing" | "refused" | "module-not-found";
  access?: Partial<DatabaseAccess>;
  project?: Partial<ProjectModules>;
  proposal?: MappingProposal;
  /** How many reads of the analysis answer `running` before it is done. */
  runningReads?: number;
  /** How many reads of the project's state, after the write, answer as a project that is down. */
  downReads?: number;
  /** The project never lists the connection it declared: it needs a restart. */
  neverLoads?: boolean;
  /** The analysis fails with this error. */
  analysisError?: string;
  /** The write is refused with this message. */
  refusal?: string;
  /** The connections the project has already, by id, with what their tables read answers. */
  existing?: Record<string, ExistingConnection>;
}

/** Everything the fake answers. */
export type BuilderAnswer =
  | DatabaseConnection[]
  | ProjectModules
  | DatabaseAccess
  | { wiring: Record<string, never> }
  | { wiring: { modules: { id: string }[]; unrecorded: { id: string }[] } }
  | OpResult<MappedRelation[]>
  | { due: boolean }
  | OpResult<{ files: string[] }>
  | OpResult<{ variable: string }>
  | OpResult<AnalysisState>;

function notFound(): Error {
  return Object.assign(new Error("not found"), {
    data: { code: "not_found" },
  });
}

/** What the fetch client throws for a route the server does not have. */
function routeMissing(): Error {
  return Object.assign(new Error("[GET] 404 Not Found"), {
    status: 404,
    statusCode: 404,
    data: { message: "Not Found" },
  });
}

/** The builder's refusal of a read, in its own words. */
export const REFUSAL_REASON = "Only the project owner may read this.";

function refused(): Error {
  return Object.assign(new Error("[GET] 403 Forbidden"), {
    status: 403,
    statusCode: 403,
    data: { message: REFUSAL_REASON },
  });
}

/**
 * A fake of the dms-assistant builder routes the connect flow reads and
 * writes: it records every call, and answers from a script that moves on as
 * the flow writes the connection, reloads and analyses it.
 */
export class FakeBuilder {
  readonly calls: BuilderCall[] = [];
  /** The schemas the last analysis was asked to read. */
  analysedSchemas: string[] | undefined;
  /** The same as {@link answer}, as the `fetch` the flow is given. */
  readonly fetch = vi
    .fn()
    .mockImplementation((url: string, options: FetchOptions) =>
      Promise.resolve().then(() => this.answer(url, options)),
    );
  isWritten = false;
  private downLeft: number;
  private runningLeft: number;
  private analysisStarted = false;
  private readonly script: BuilderScript;

  constructor(script: BuilderScript = {}) {
    this.script = script;
    this.downLeft = script.downReads ?? 0;
    this.runningLeft = script.runningReads ?? 0;
  }

  /** The calls to `path`, in order. */
  to(method: string, path: string): BuilderCall[] {
    return this.calls.filter(
      (call) => call.method === method && call.path === path,
    );
  }

  /** Records the call and answers it, or throws as a failed request does. */
  answer(url: string, options: FetchOptions = {}): BuilderAnswer {
    const call = { ...options, path: url.replace("/api/builder", "") };
    this.calls.push(call);
    if (options.method !== "GET") return this.write(call);
    const existing = this.script.existing?.[call.query?.connection ?? ""];
    return existing
      ? this.readExisting(call.path, existing)
      : this.read(call.path);
  }

  /** Answers the reads of a connection the project has already. */
  private readExisting(
    path: string,
    existing: ExistingConnection,
  ): BuilderAnswer {
    switch (path) {
      case "/database/connection":
        if (existing.fails) throw new Error("fetch failed");
        return { wiring: { modules: [{ id: "tables" }], unrecorded: [] } };
      case "/database/mapping":
        return {
          ok: true,
          data: (existing.mapped ?? []).map((mapped) => ({ resource: mapped })),
        };
      case "/database/analysis":
        if (!existing.proposal) throw notFound();
        return {
          ok: true,
          data: {
            id: "a0",
            connection: existing.proposal.connection,
            status: "done",
            progress: { relations: 1, described: 1 },
            proposal: existing.proposal,
          },
        };
      default:
        throw new Error(`no route GET ${path}`);
    }
  }

  private read(path: string): BuilderAnswer {
    switch (path) {
      case "/database/connections":
        if (this.script.connectionsFail === "missing") throw routeMissing();
        if (this.script.connectionsFail === "refused") throw refused();
        if (this.script.connectionsFail === "module-not-found") {
          throw Object.assign(notFound(), {
            status: 404,
            statusCode: 404,
            data: { code: "not_found", message: REFUSAL_REASON },
          });
        }
        return this.connectionList();
      case "/database/project":
        return { ...PROJECT, ...this.script.project };
      case "/database/connection":
        if (!this.isWritten) throw notFound();
        return { wiring: {} };
      case "/database/reload":
        if (this.isWritten && this.downLeft > 0) {
          this.downLeft -= 1;
          throw new Error("fetch failed");
        }
        return { due: false };
      case "/database/analysis":
        return this.latestAnalysis();
      default:
        throw new Error(`no route GET ${path}`);
    }
  }

  private write(call: BuilderCall): BuilderAnswer {
    switch (call.path) {
      case "/database/connections/check":
        return { ...ACCESS, ...this.script.access };
      case "/database/project":
        return this.writeProject();
      case "/database/connection/url":
        this.isWritten = true;
        return { ok: true, data: { variable: "BUILDER_DB_SHOP_URL" } };
      case "/database/analyse":
        return this.startAnalysis(call);
      default:
        throw new Error(`no route POST ${call.path}`);
    }
  }

  private writeProject(): OpResult<{ files: string[] }> {
    const { refusal } = this.script;
    if (refusal) {
      return { ok: false, error: { code: "unsupported", detail: refusal } };
    }
    this.isWritten = true;
    return { ok: true, data: { files: [] } };
  }

  private connectionList(): DatabaseConnection[] {
    const loaded =
      this.isWritten && !this.script.neverLoads
        ? [{ id: "shop", engine: "postgres", database: "shop" }]
        : [];
    return [...(this.script.connections ?? []), ...loaded];
  }

  private startAnalysis(call: BuilderCall): OpResult<AnalysisState> {
    const { body } = call;
    this.analysisStarted = true;
    this.analysedSchemas =
      isObject(body) && Array.isArray(body.schemas)
        ? body.schemas.map(String)
        : undefined;
    return {
      ok: true,
      data: {
        id: "a1",
        connection: "shop",
        status: "running",
        progress: { relations: 0, described: 0 },
      },
    };
  }

  private latestAnalysis(): OpResult<AnalysisState> {
    if (!this.analysisStarted) throw notFound();
    const base = { id: "a1", connection: "shop" };
    const { analysisError, proposal = PROPOSAL } = this.script;
    if (analysisError) {
      return {
        ok: true,
        data: {
          ...base,
          status: "failed",
          progress: { relations: 3, described: 3 },
          error: analysisError,
        },
      };
    }
    if (this.runningLeft > 0) {
      this.runningLeft -= 1;
      return {
        ok: true,
        data: {
          ...base,
          status: "running",
          progress: { relations: 3, described: 1 },
        },
      };
    }
    const isAnswered = this.analysedSchemas !== undefined;
    return {
      ok: true,
      data: {
        ...base,
        status: "done",
        progress: { relations: 3, described: 3 },
        proposal: isAnswered
          ? {
              ...proposal,
              open: proposal.open.filter((item) => item.kind !== "schemas"),
            }
          : proposal,
      },
    };
  }
}

/** A clock a flow runs on: `sleep` moves it, so a wait of minutes takes no time. */
export function fakeClock() {
  let at = 0;
  return {
    now: () => at,
    sleep: (ms: number) => {
      at += ms;
      return Promise.resolve();
    },
  };
}
