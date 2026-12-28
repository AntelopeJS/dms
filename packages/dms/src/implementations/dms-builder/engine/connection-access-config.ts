import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";
import {
  type CoreModule,
  loadProjectConfig,
} from "../../../utils/load-project-config";
import { localPackageName } from "./dms-database";
import { findConfigFile } from "./modules";
import { resolveProjectRoot } from "./project";
import { isString } from "./scalar-guards";

/**
 * Why a connection may not be written: its access says so (`configured`), the configuration could
 * not be loaded (`unresolved`), or `@antelopejs/core`, which loads it, is missing (`core-missing`).
 */
export type ReadOnlyCause = "configured" | "unresolved" | "core-missing";

/**
 * What the project lets the builder do on an external connection: write, or only read, with why
 * it may not write.
 */
export type ResolvedAccess =
  | { access: "read-write" }
  | { access: "read"; cause: ReadOnlyCause; reason: string };

const ResolutionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("loaded"),
    environment: z.string(),
    modules: z.record(z.string(), z.unknown()),
  }),
  z.object({ kind: z.literal("core-missing") }),
  z.object({ kind: z.literal("failed"), detail: z.string() }),
]);

/** The project configuration as core loads it for an operation, or why it could not. */
type Resolution = z.infer<typeof ResolutionSchema>;

const DMS_DATABASE_ID = "dms-database";
const DMS_DATABASE_PACKAGE = "@antelopejs/dms-database";
const CORE_PACKAGE = "@antelopejs/core";

/** What the builder reads from a thrown value. */
const ThrownSchema = z
  .object({ message: z.string(), code: z.unknown().optional() })
  .catch({ message: "an error with no message" });

type Thrown = z.infer<typeof ThrownSchema>;

function thrown(cause: unknown): Thrown {
  return ThrownSchema.parse(cause);
}

let launchEnvironment: string | undefined;

/**
 * Records the environment core launched the project with, so the access is resolved for it.
 * Until then, core's default environment is used.
 *
 * @param environment `GetRuntimeInfo().env`
 */
export function recordLaunchEnvironment(environment: string | undefined): void {
  launchEnvironment = environment;
}

/** Loads the project configuration with core's own `ConfigLoader`, or says why it could not. */
async function loadResolution(): Promise<Resolution> {
  let core: CoreModule;
  try {
    core = await import("@antelopejs/core");
  } catch (error) {
    const { code, message } = thrown(error);
    return code === "MODULE_NOT_FOUND" && message.includes(`'${CORE_PACKAGE}'`)
      ? { kind: "core-missing" }
      : { kind: "failed", detail: message };
  }
  try {
    const environment = launchEnvironment ?? core.DEFAULT_ENV;
    const config = await loadProjectConfig(core, {
      projectPath: resolveProjectRoot(),
      configPath: findConfigFile(),
      environment,
    });
    const modules = ResolutionSchema.safeParse({
      kind: "loaded",
      environment,
      modules: config.modules ?? {},
    });
    return modules.success
      ? modules.data
      : { kind: "failed", detail: "its modules are not plain objects" };
  } catch (error) {
    return { kind: "failed", detail: thrown(error).message };
  }
}

const operationAccess = new AsyncLocalStorage<Resolution>();

/**
 * Runs an operation with the project configuration core loads for the launch environment, so
 * its access checks read what dms-database receives: the entry, that environment's member of
 * `environments`, `antelope.<id>.json`, then `envOverrides`, in core's order. Each operation
 * loads its own and reads only its own, so a change applies without a restart and concurrent
 * operations never see each other's.
 */
export async function withConnectionAccess<T>(
  work: () => T | Promise<T>,
): Promise<T> {
  const resolution = await loadResolution();
  return operationAccess.run(resolution, work);
}

/** The parts of a loaded module entry the access is read from; other members pass through. */
const ModuleEntrySchema = z
  .object({
    source: z
      .object({
        type: z.string().optional(),
        package: z.string().optional(),
        path: z.string().optional(),
      })
      .passthrough()
      .optional(),
    config: z
      .object({
        externalConnections: z.record(z.string(), z.unknown()).optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const ConnectionSettingSchema = z
  .object({ access: z.unknown().optional() })
  .passthrough();

type ModuleEntry = z.infer<typeof ModuleEntrySchema>;

function isDmsDatabaseEntry(
  id: string,
  entry: ModuleEntry | undefined,
): boolean {
  return (
    id === DMS_DATABASE_ID || entry?.source?.package === DMS_DATABASE_PACKAGE
  );
}

function isDmsDatabaseFolder(entry: ModuleEntry | undefined): boolean {
  const { type, path } = entry?.source ?? {};
  return (
    type === "local" &&
    path !== undefined &&
    localPackageName(path) === DMS_DATABASE_PACKAGE
  );
}

function configured(reason: string): ResolvedAccess {
  return { access: "read", cause: "configured", reason };
}

/** What the dms-database entry says about a connection, completing "… for the <env> environment". */
function accessOf(
  id: string,
  entry: ModuleEntry | undefined,
  connection: string,
): ResolvedAccess {
  const where = `\`config.externalConnections.${connection}.access\` of the ${id} module`;
  if (!entry) {
    return configured(`the ${id} module is not a plain object`);
  }
  const connections = entry.config?.externalConnections ?? {};
  if (!Object.hasOwn(connections, connection)) {
    return configured(`${where} is not set, and "read" is the default,`);
  }
  const setting = ConnectionSettingSchema.safeParse(connections[connection]);
  if (!setting.success) {
    return configured(`${where} is not under a plain object`);
  }
  const { access } = setting.data;
  if (access === "read-write") {
    return { access: "read-write" };
  }
  return configured(
    `${where} is ${isString(access) ? JSON.stringify(access) : "not a string"}`,
  );
}

function loadedAccess(
  modules: Extract<Resolution, { kind: "loaded" }>["modules"],
  environment: string,
  connection: string,
): ResolvedAccess {
  const entries = Object.entries(modules).map(
    ([id, raw]): [string, ModuleEntry | undefined] => {
      const parsed = ModuleEntrySchema.safeParse(raw);
      return [id, parsed.success ? parsed.data : undefined];
    },
  );
  const found =
    entries.find(([id, entry]) => isDmsDatabaseEntry(id, entry)) ??
    entries.find(([, entry]) => isDmsDatabaseFolder(entry));
  if (!found) {
    return configured(
      `no dms-database module is loaded for the "${environment}" environment, and "read" is the default`,
    );
  }
  const resolved = accessOf(found[0], found[1], connection);
  return resolved.access === "read-write"
    ? resolved
    : configured(`${resolved.reason} for the "${environment}" environment`);
}

/**
 * The access the running operation's configuration gives a connection:
 * `config.externalConnections.<id>.access` of the loaded dms-database module. Anything but
 * `"read-write"` there, a configuration that could not be loaded included, is `"read"`.
 */
export function connectionAccess(connection: string): ResolvedAccess {
  const resolution = operationAccess.getStore();
  if (!resolution) {
    return {
      access: "read",
      cause: "unresolved",
      reason: "the configuration was not loaded for this operation",
    };
  }
  switch (resolution.kind) {
    case "loaded":
      return loadedAccess(
        resolution.modules,
        resolution.environment,
        connection,
      );
    case "core-missing":
      return {
        access: "read",
        cause: "core-missing",
        reason:
          "the builder cannot load @antelopejs/core, which resolves the project configuration",
      };
    case "failed":
      return {
        access: "read",
        cause: "unresolved",
        reason: `the project configuration could not be loaded: ${resolution.detail}`,
      };
  }
}
