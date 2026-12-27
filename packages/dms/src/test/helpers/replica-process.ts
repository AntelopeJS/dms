import { type ChildProcess, spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { bin } from "@antelopejs/core/package.json";
import type { AntelopeModuleConfig } from "@antelopejs/interface-core/config";
import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import {
  HARNESS_MODULES,
  UNREACHABLE_CLIENT_BASE_URL,
} from "./harness-modules";

const MODULE_ROOT = resolve(__dirname, "../../..");
const PROVIDERS = join(MODULE_ROOT, ".antelope/cache/@antelopejs");
const INSTALLED_API = join(MODULE_ROOT, "node_modules/@antelopejs/api");
const INSTALLED_MONGODB = join(MODULE_ROOT, "node_modules/@antelopejs/mongodb");
const INSTALLED_POSTGRES = join(
  MODULE_ROOT,
  "node_modules/@antelopejs/postgres",
);
const INSTALLED_EVENT_STORE = join(
  MODULE_ROOT,
  "node_modules/@antelopejs/event-store-database",
);
const AJS = join(MODULE_ROOT, "node_modules/@antelopejs/core", bin.ajs);
export const REPLICA_SECRET = "r".repeat(32);
const READY_POLL_MS = 250;
const CONFIG_FILE = "antelope.config.ts";

/** The lease timing a replica runs on, short enough for a test to outlast. */
export const LEASE = {
  renewEveryMs: 500,
  staleAfterMs: 3000,
  pollEveryMs: 250,
};

/** The erasure timing a replica runs on, short enough for a test to outlast. */
export const ERASURE = {
  pollEveryMs: 250,
  firstRetryMs: 500,
  holdMs: 3000,
};

const PortKit = z.object({
  restartablePort: z.function({
    input: [z.array(z.number())],
    output: z.promise(z.number()),
  }),
});

/** A port the e2e kit allocator gives, which a restart can listen on again. */
function replicaPort(): Promise<number> {
  const kit = PortKit.parse(require(join(MODULE_ROOT, "e2e/processes.mjs")));
  return kit.restartablePort([]);
}

/**
 * The server a replica keeps its rows on: a MongoDB, the harness's own by
 * default, or a PostgreSQL server.
 */
type ReplicaDatabase =
  | { mongoUrl?: string; postgresUrl?: never }
  | { postgresUrl: string; mongoUrl?: never };

/** Where a replica keeps its rows, and what else its process is handed. */
export type ReplicaOptions = ReplicaDatabase & {
  env?: Record<string, string>;
  /** Entries of its config's `modules`, besides the ones every replica loads. */
  modules?: Record<string, AntelopeModuleConfig>;
  /** Its config's `envOverrides`. */
  envOverrides?: Record<string, string[]>;
  /** Its config is what a function returns, not an object. */
  builtByFunction?: boolean;
};

function provider(name: keyof typeof HARNESS_MODULES) {
  return {
    source: {
      type: "local",
      path: join(PROVIDERS, `${name}@${HARNESS_MODULES[name]}`),
    },
  };
}

function databaseModule(database: string, options: ReplicaDatabase) {
  if (options.postgresUrl !== undefined) {
    return {
      postgres: {
        source: { type: "local", path: INSTALLED_POSTGRES },
        config: { url: options.postgresUrl },
      },
    };
  }
  return {
    mongodb: {
      source: { type: "local", path: INSTALLED_MONGODB },
      config: {
        url: options.mongoUrl ?? process.env.TEST_MONGO_URL,
        database,
      },
    },
  };
}

function projectConfig(
  database: string,
  options: ReplicaOptions,
  port: number,
  directory: string,
) {
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    name: "dms-replica-test",
    cacheFolder: join(directory, "cache"),
    logging: { channelFilter: { "*": "warn" } },
    modules: {
      dms: {
        source: { type: "local", path: MODULE_ROOT },
        config: {
          clientBaseUrl: UNREACHABLE_CLIENT_BASE_URL,
          auth: { jwtSecret: REPLICA_SECRET },
          htmlRender: { serviceSecret: REPLICA_SECRET },
          frontend: { bootstrapSecret: REPLICA_SECRET },
          provisioningLease: LEASE,
          userErasure: ERASURE,
        },
      },
      "replica-host": {
        source: {
          type: "local",
          path: join(MODULE_ROOT, "test-hosts/replica-host"),
        },
      },
      ...databaseModule(database, options),
      "event-store-database": {
        source: { type: "local", path: INSTALLED_EVENT_STORE },
      },
      "auth-jwt": {
        ...provider("auth-jwt"),
        config: { secret: REPLICA_SECRET },
      },
      api: {
        source: { type: "local", path: INSTALLED_API },
        config: {
          publicBaseUrl: baseUrl,
          servers: [{ protocol: "http", host: "127.0.0.1", port }],
        },
      },
      "file-storage-local": {
        ...provider("file-storage-local"),
        config: {
          storagePath: join(directory, "storage"),
          baseUrl,
          defaultVisibility: "private",
        },
      },
      nodemailer: {
        ...provider("nodemailer"),
        config: { host: "127.0.0.1", port: 1 },
      },
      ...options.modules,
    },
    envOverrides: options.envOverrides,
  };
}

/** A replica: its own process and project folder, on a shared database. */
export class ReplicaProcess {
  private output = "";
  private exit: number | string | null | undefined;

  private constructor(
    private readonly child: ChildProcess,
    private readonly directory: string,
    private readonly port: number,
  ) {
    const append = (chunk: Buffer) => {
      this.output += chunk.toString();
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    child.once("exit", (code, signal) => {
      this.exit = code ?? signal;
    });
  }

  static async start(
    database: string,
    holdMs: number,
    options: ReplicaOptions = {},
  ): Promise<ReplicaProcess> {
    const directory = await mkdtemp(join(tmpdir(), "dms-replica-"));
    const port = await replicaPort();
    const config = JSON.stringify(
      projectConfig(database, options, port, directory),
      null,
      2,
    );
    await writeFile(
      join(directory, CONFIG_FILE),
      `export default ${options.builtByFunction ? `() => (${config})` : config};\n`,
    );
    const child = spawn(
      process.execPath,
      [AJS, "project", "run", "--project", directory],
      {
        cwd: directory,
        env: {
          ...process.env,
          ...options.env,
          REPLICA_HOST_HOLD_MS: String(holdMs),
        },
      },
    );
    return new ReplicaProcess(child, directory, port);
  }

  /** The base URL its API answers on. */
  get baseUrl(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  get configFile(): string {
    return join(this.directory, CONFIG_FILE);
  }

  get running(): boolean {
    return this.exit === undefined;
  }

  /** What the process printed so far, for the assertion messages. */
  get log(): string {
    return this.output;
  }

  count(line: string): number {
    return this.output.split("\n").filter((text) => text.includes(line)).length;
  }

  /** Resolves once the HTTP gate opened; throws if the process exits first. */
  async started(): Promise<void> {
    while (this.running) {
      const status = await fetch(
        `http://127.0.0.1:${this.port}/api/system-state`,
      ).then(
        (response) => response.status,
        () => undefined,
      );
      if (status !== undefined && status !== 503) return;
      await setTimeout(READY_POLL_MS);
    }
    throw new Error(`Replica exited with ${this.exit}:\n${this.output}`);
  }

  /** Resolves once `line` was printed `times` times. */
  async printed(line: string, times = 1): Promise<void> {
    while (this.running && this.count(line) < times) {
      await setTimeout(READY_POLL_MS);
    }
    if (this.count(line) < times) {
      throw new Error(`Replica exited with ${this.exit}:\n${this.output}`);
    }
  }

  /** Asks the process to stop, and resolves once its shutdown ended. */
  async stop(): Promise<void> {
    if (this.running) this.child.kill("SIGTERM");
    while (this.running) await setTimeout(READY_POLL_MS);
  }

  /** Ends the process without any shutdown running. */
  async kill(): Promise<void> {
    if (this.running) this.child.kill("SIGKILL");
    while (this.running) await setTimeout(READY_POLL_MS);
  }

  async remove(): Promise<void> {
    await this.kill();
    await rm(this.directory, { recursive: true, force: true });
  }
}
