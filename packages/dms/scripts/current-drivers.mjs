import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import semver from "semver";
import { z } from "zod";

const dmsRoot = fileURLToPath(new URL("..", import.meta.url));
const ajs = path.join(dmsRoot, "node_modules", ".bin", "ajs");

const BOOT_TIMEOUT_MS = 600_000;
const POLL_MS = 1_000;
const SECRET = "current-drivers-secret-of-at-least-32-bytes";
const DATABASE = "@antelopejs/interface-database";
const CATALOG = "@antelopejs/interface-database-catalog";
const MONGODB = "@antelopejs/mongodb";
const POSTGRES = "@antelopejs/postgres";

/** The npm modules a dms project runs with, the database drivers included. */
const PACKAGES = [
  "@antelopejs/api",
  "@antelopejs/auth-jwt",
  "@antelopejs/file-storage-local",
  "@antelopejs/nodemailer",
  MONGODB,
  POSTGRES,
];

const DistTags = z.object({ latest: z.string(), next: z.string().optional() });
const Address = z.object({ port: z.number() });

/**
 * Runs a command with its output captured, and prints that output only when
 * the command fails.
 *
 * @param {string} command
 * @param {string[]} args
 * @returns {Promise<string>}
 */
async function run(command, args) {
  try {
    const { stdout } = await promisify(execFile)(command, args, {
      encoding: "utf8",
    });
    return stdout;
  } catch (error) {
    const failed = z
      .object({ stdout: z.string(), stderr: z.string() })
      .safeParse(error);
    if (!failed.success) throw error;
    process.stderr.write(failed.data.stdout + failed.data.stderr);
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
}

/**
 * The newest build of `name` on npm: its `next` preview, which each merge to
 * its main branch publishes, unless a later stable release replaced it.
 *
 * @param {string} name
 * @returns {Promise<string>}
 */
async function currentVersion(name) {
  const tags = DistTags.parse(
    JSON.parse(await run("npm", ["view", name, "dist-tags", "--json"])),
  );
  return tags.next !== undefined && semver.gt(tags.next, tags.latest)
    ? tags.next
    : tags.latest;
}

/** @returns {Promise<number>} A port no process listens on now. */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = Address.parse(server.address());
      server.close(() => resolve(port));
    });
  });
}

/**
 * The modules of the project. With `saved`, it also holds what the Builder's
 * connect batch adds for a MongoDB and a PostgreSQL database: each driver
 * module, kept behind the project's own database, and the dms catalog
 * connection to it. Their ids sort before `dms` and `mongodb`, as the
 * Builder's do, so core takes the shared interface copies from them first.
 *
 * @param {{
 *   versions: Record<string, string>,
 *   port: number,
 *   mongoUrl: string,
 *   postgresUrl: string,
 *   storage: string,
 * }} project
 * @param {boolean} saved
 * @returns {Record<string, unknown>}
 */
function projectModules(project, saved) {
  /** @param {string} name */
  const source = (name) => ({
    type: "package",
    package: name,
    version: project.versions[name],
  });
  const external = { mode: "external", statementTimeoutMs: 30_000 };
  /** @type {Record<string, unknown>} */
  const modules = {
    dms: {
      source: { type: "local", path: dmsRoot, installCommand: [] },
      config: {
        auth: { jwtSecret: SECRET },
        htmlRender: { serviceSecret: SECRET },
        frontend: { bootstrapSecret: SECRET },
        mcp: { enabled: false },
      },
      importOverrides: saved
        ? [
            { interface: DATABASE, source: "mongodb" },
            { interface: CATALOG, source: "builder-db-mongo", id: "mongo" },
            { interface: CATALOG, source: "builder-db-pg", id: "pg" },
          ]
        : [],
    },
    mongodb: {
      source: source(MONGODB),
      config: { url: project.mongoUrl, database: "current_drivers" },
    },
    "auth-jwt": {
      source: source("@antelopejs/auth-jwt"),
      config: { secret: SECRET },
    },
    api: {
      source: source("@antelopejs/api"),
      config: {
        servers: [{ protocol: "http", host: "127.0.0.1", port: project.port }],
      },
    },
    nodemailer: {
      source: source("@antelopejs/nodemailer"),
      config: { host: "127.0.0.1", port: 9 },
    },
    "file-storage-local": {
      source: source("@antelopejs/file-storage-local"),
      config: {
        storagePath: project.storage,
        baseUrl: "${@api.API_LOCAL_BASE_URL}",
        defaultVisibility: "private",
      },
    },
  };
  if (saved) {
    modules["builder-db-mongo"] = {
      source: source(MONGODB),
      config: {
        ...external,
        url: project.mongoUrl,
        database: "current_drivers_external",
      },
      exportPriority: { [DATABASE]: -1 },
      disabledExports: ["@antelopejs/interface-mongodb"],
    };
    modules["builder-db-pg"] = {
      source: source(POSTGRES),
      config: { ...external, url: project.postgresUrl },
      exportPriority: { [DATABASE]: -1 },
    };
  }
  return modules;
}

/**
 * Starts the project and waits until dms answers on `port`, then stops it.
 *
 * @param {string} project
 * @param {number} port
 * @param {string} log The file that receives the backend's output
 * @returns {Promise<void>}
 * @throws When the backend exits or does not answer in time, after it prints its log
 */
async function bootOnce(project, port, log) {
  const output = fs.openSync(log, "w");
  const backend = spawn(ajs, ["project", "run", "-p", project], {
    stdio: ["ignore", output, output],
    detached: true,
  });
  fs.closeSync(output);
  /** @type {number | null | undefined} */
  let exitCode;
  const exited = new Promise((resolve) => {
    backend.once("exit", (code) => {
      exitCode = code;
      resolve(code);
    });
  });
  const url = `http://127.0.0.1:${port}/api/onboarding/informations`;
  const deadline = Date.now() + BOOT_TIMEOUT_MS;
  try {
    while (Date.now() < deadline) {
      if (exitCode !== undefined) {
        throw new Error(`the backend exited with ${exitCode}`);
      }
      const answer = await fetch(url).catch(() => undefined);
      if (answer?.ok) return;
      await sleep(POLL_MS);
    }
    throw new Error(`the backend did not answer ${url} in time`);
  } catch (error) {
    process.stderr.write(fs.readFileSync(log, "utf8"));
    throw error;
  } finally {
    if (exitCode === undefined && backend.pid !== undefined) {
      process.kill(-backend.pid, "SIGTERM");
      await exited;
    }
  }
}

/**
 * Boots this checkout's dms in a new project beside the current build of
 * every module in {@link PACKAGES}, then restarts it with a saved MongoDB
 * connection and a saved PostgreSQL connection. Each module brings its own
 * interface packages, so an interface that dms pins and a driver does not
 * match stops the backend here.
 *
 * @param {string} postgresUrl A PostgreSQL server the saved connection reaches
 * @returns {Promise<void>}
 * @throws When the backend does not answer after the first boot or the restart
 */
async function bootWithCurrentModules(postgresUrl) {
  /** @type {Record<string, string>} */
  const versions = {};
  for (const name of PACKAGES) versions[name] = await currentVersion(name);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "current-drivers-"));
  const mongod = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    binary: { version: "8.0.8" },
  });
  try {
    const root = path.join(work, "project");
    fs.mkdirSync(root);
    fs.writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "current-drivers", private: true }),
    );
    const project = {
      versions,
      port: await freePort(),
      mongoUrl: mongod.getUri(),
      postgresUrl,
      storage: path.join(work, "storage"),
    };
    for (const saved of [false, true]) {
      const config = {
        name: "current-drivers",
        cacheFolder: ".antelope/cache",
        modules: projectModules(project, saved),
      };
      fs.writeFileSync(
        path.join(root, "antelope.config.ts"),
        `export default ${JSON.stringify(config, null, 2)};\n`,
      );
      await bootOnce(
        root,
        project.port,
        path.join(work, saved ? "restart.log" : "first-boot.log"),
      );
    }
  } catch (error) {
    process.stderr.write(`current versions: ${JSON.stringify(versions)}\n`);
    throw error;
  } finally {
    await mongod.stop();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

await bootWithCurrentModules(
  z
    .string({ error: "set CURRENT_DRIVERS_POSTGRES_URL to a PostgreSQL URL" })
    .parse(process.env.CURRENT_DRIVERS_POSTGRES_URL),
);
