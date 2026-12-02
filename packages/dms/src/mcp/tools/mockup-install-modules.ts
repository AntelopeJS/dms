import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { z } from "zod";
import {
  defaultMockupsDir,
  type InstalledModules,
  installArguments,
  installCommand,
  type ListedCatalogModule,
  listedCatalogModules,
  type MockupName,
  parseSpecObject,
  readSpecText,
  uninstalledModuleReason,
} from "../../mockup";
import {
  listCatalogDeclarations,
  listRuntimeModules,
  loadStoreCatalog,
  runStoreWork,
  type StoreDeclaration,
} from "../../store";
import { runPackageManager } from "../../utils/package-manager/index";
import {
  defineTool,
  jsonResult,
  type McpToolResult,
  textResult,
} from "../tool";
import { mockupArgument, withMockup } from "./mockup-support";

const INSTALL_TIMEOUT_MS = 5 * 60_000;
const MAX_BUFFER_BYTES = 8 * 1024 * 1024;
const MAX_DETAIL_LENGTH = 1000;

const ExecFailureSchema = z.object({
  stdout: z.string().optional(),
  stderr: z.string().optional(),
  message: z.string().optional(),
});

/** Runs `ajs project modules add <packageName>` in the project; rejects when it fails. */
export type ModuleInstaller = (packageName: string) => Promise<void>;

/**
 * The installer that runs `ajs project modules add <package>` in the project
 * through `runner`, the package manager's runner: the package is one argument
 * of the command, never split on spaces.
 */
export function createModuleInstaller(
  runner: typeof runPackageManager = runPackageManager,
): ModuleInstaller {
  return async (packageName) => {
    const { projectPath } = await GetRuntimeInfo();
    await runner("pnpm", installArguments(packageName), {
      cwd: projectPath,
      timeout: INSTALL_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
    });
  };
}

/** The installer a project runs: the `ajs` CLI of the project, through its package manager. */
export const runModuleInstall: ModuleInstaller = createModuleInstaller();

/** What happened to one module of the spec. */
type ModuleOutcome =
  | { id: string; package: string; outcome: "running" }
  | { id: string; package: string; outcome: "skipped"; detail: string }
  | {
      id: string;
      package: string;
      outcome: "installed" | "failed";
      command: string;
      detail?: string;
    };

function failureDetail(error: unknown): string {
  const failure = ExecFailureSchema.safeParse(error).data ?? {};
  const text = (failure.stderr || failure.stdout || failure.message || "")
    .trim()
    .slice(-MAX_DETAIL_LENGTH);
  return text || "the command failed without output";
}

async function installedState(
  catalog: Awaited<ReturnType<typeof loadStoreCatalog>>,
): Promise<InstalledModules> {
  const [declarations, runtime] = await Promise.all([
    listCatalogDeclarations(catalog).catch(
      () => new Map<string, StoreDeclaration>(),
    ),
    listRuntimeModules(),
  ]);
  return { declarations, runtime: [...runtime.values()] };
}

async function installOne(
  module: ListedCatalogModule,
  installed: InstalledModules,
  install: ModuleInstaller,
): Promise<ModuleOutcome> {
  const base = { id: module.id, package: module.package };
  const reason = uninstalledModuleReason(module, installed);
  if (reason === undefined) return { ...base, outcome: "running" };
  if (installed.declarations.has(module.id)) {
    return { ...base, outcome: "skipped", detail: reason };
  }
  const command = installCommand(module.package);
  try {
    await install(module.package);
    return { ...base, outcome: "installed", command };
  } catch (error) {
    return {
      ...base,
      outcome: "failed",
      command,
      detail: failureDetail(error),
    };
  }
}

function answerOf(outcomes: ModuleOutcome[]): McpToolResult {
  const failed = outcomes.some((entry) => entry.outcome === "failed");
  const added = outcomes.some((entry) => entry.outcome === "installed");
  return jsonResult(
    {
      ok: !failed,
      modules: outcomes,
      ...(added && {
        next: "Restart the backend so the installed modules load, then read the mockup again: their pages, settings and tenancy come from what they register.",
      }),
    },
    failed,
  );
}

async function installMissing(
  name: MockupName,
  install: ModuleInstaller,
): Promise<McpToolResult> {
  const text = await readSpecText(defaultMockupsDir(), name);
  if (text === undefined) {
    return textResult(
      `Mockup "${name}" has no spec.json. Call mockup_write_spec to create it.`,
      true,
    );
  }
  const catalog = await loadStoreCatalog();
  const modules = listedCatalogModules(parseSpecObject(text)?.modules, catalog);
  const [first] = modules;
  if (first === undefined) return answerOf([]);
  const done = await runStoreWork("install", first.id, async (focus) => {
    const installed = await installedState(catalog);
    const outcomes: ModuleOutcome[] = [];
    for (const module of modules) {
      focus(module.id);
      outcomes.push(await installOne(module, installed, install));
    }
    return outcomes;
  });
  if (!done.ran) {
    return textResult(
      `The module store is busy (${done.busy.kind} on ${done.busy.moduleId}), so nothing was installed. Call again once it has finished.`,
      true,
    );
  }
  return answerOf(done.value);
}

/**
 * `mockup_install_modules` over `install`: a test passes an installer that
 * runs nothing, and the tool the server serves runs the project's `ajs`.
 */
export function createInstallModulesTool(install: ModuleInstaller) {
  return defineTool({
    name: "mockup_install_modules",
    title: "Install the modules of a mockup",
    description:
      "Installs the catalog modules mockup `mockup` lists that the project does not have, each with `ajs project modules add <package>` run in the project. It changes the project's antelope.config.ts and node_modules, so ASK THE USER first: name the modules (`mockup_module_catalog` lists them with their packages, and `mockup_write_spec` warns of each missing one with its command) and pass `approved: true` only after the user said yes. With `approved` false or absent nothing runs and the call is refused. The installs run as the module store's one operation, so the Modules page and the mockup's module store refuse another while they run, and the call is refused, nothing installed, while the store is busy. A module the project already runs is left alone, and one antelope.config.ts declares but the backend does not run is reported, not reinstalled: its warning says how to enable or start it. Answers `{ ok, modules: [{ id, package, outcome, command?, detail? }], next? }`, `outcome` being `installed`, `failed` (with the command's last output as `detail`), `skipped` or `running`. Restart the backend afterwards: an installed module registers its pages, settings and tenancy when it loads, which is what the mockup then reads. Needs Full access.",
    effect: "project",
    input: z.object({
      mockup: mockupArgument,
      approved: z
        .boolean()
        .describe(
          "true only when the user said yes to installing the spec's missing modules. false, or anything else, refuses the call.",
        ),
    }),
    run: ({ mockup, approved }) => {
      if (approved !== true) {
        return Promise.resolve(
          textResult(
            "mockup_install_modules was not run: the user has not approved installing modules. Show the user which modules the mockup lists that the project lacks, ask them, and call again with approved: true only after they said yes.",
            true,
          ),
        );
      }
      return withMockup(mockup, (name) => installMissing(name, install));
    },
  });
}

/** `mockup_install_modules`: installs the modules a mockup lists that the project lacks, once the user approved. */
export const mockupInstallModulesTool =
  createInstallModulesTool(runModuleInstall);
