import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { z } from "zod";
import {
  defaultMockupsDir,
  type InstalledModules,
  type InstallStep,
  installStep,
  type ListedCatalogModule,
  listedCatalogModules,
  type MockupName,
  moduleNotRunning,
  parseSpecObject,
  readInstalledModules,
  readSpecText,
  uninstalledModuleReason,
} from "../../mockup";
import { loadStoreCatalog, runStoreWork } from "../../store";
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

/** Runs the command of `step` in the project; rejects when it fails. */
export type ModuleInstaller = (step: InstallStep) => Promise<void>;

/**
 * The installer that runs a step's command in the project through `runner`,
 * the package manager's runner, with the step's fixed arguments.
 */
export function createModuleInstaller(
  runner: typeof runPackageManager = runPackageManager,
): ModuleInstaller {
  return async (step) => {
    const { projectPath } = await GetRuntimeInfo();
    await runner("pnpm", step.pnpmArguments, {
      cwd: projectPath,
      timeout: INSTALL_TIMEOUT_MS,
      maxBuffer: MAX_BUFFER_BYTES,
    });
  };
}

/** The installer a project runs, through its package manager. */
export const runModuleInstall: ModuleInstaller = createModuleInstaller();

/** What happened to one module of the spec. */
type ModuleOutcome =
  | { id: string; package: string; outcome: "running" }
  | { id: string; package: string; outcome: "skipped"; detail: string }
  | {
      id: string;
      package: string;
      outcome: "failed";
      command: string;
      detail: string;
    }
  | {
      id: string;
      package: string;
      outcome: "installed";
      command: string;
      /** What is left to do before the module loads. */
      afterward: string;
    };

function failureDetail(error: unknown): string {
  const failure = ExecFailureSchema.safeParse(error).data ?? {};
  const text = (failure.stderr || failure.stdout || failure.message || "")
    .trim()
    .slice(-MAX_DETAIL_LENGTH);
  return text || "the command failed without output";
}

async function installOne(
  module: ListedCatalogModule,
  installed: InstalledModules,
  install: ModuleInstaller,
): Promise<ModuleOutcome> {
  const base = { id: module.id, package: module.package };
  const reason = uninstalledModuleReason(module, installed);
  if (reason === undefined) return { ...base, outcome: "running" };
  if (moduleNotRunning(module, installed) !== "missing") {
    return { ...base, outcome: "skipped", detail: reason };
  }
  const step = installStep(module.package, installed.projectKind);
  try {
    await install(step);
    return {
      ...base,
      outcome: "installed",
      command: step.command,
      afterward: step.afterward,
    };
  } catch (error) {
    return {
      ...base,
      outcome: "failed",
      command: step.command,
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
        next: "Do what each installed module's `afterward` says so it loads, then read the mockup again: its pages, settings and tenancy come from what it registers.",
      }),
    },
    failed,
  );
}

/** Reads what the project has of the catalog modules; a test passes one that names the project's kind. */
type InstalledReader = typeof readInstalledModules;

async function installMissing(
  name: MockupName,
  install: ModuleInstaller,
  readInstalled: InstalledReader,
): Promise<McpToolResult> {
  const text = await readSpecText(defaultMockupsDir(), name);
  if (text === undefined) {
    return textResult(
      `Mockup "${name}" has no spec.json. Call mockup_write_spec to create it.`,
      true,
    );
  }
  const spec = parseSpecObject(text);
  if (spec === undefined) {
    return textResult(
      `mockups/${name}/spec.json is not a JSON object, so its modules cannot be read. Call mockup_write_spec to replace it.`,
      true,
    );
  }
  const catalog = await loadStoreCatalog();
  const modules = listedCatalogModules(spec.modules, catalog);
  const [first] = modules;
  if (first === undefined) return answerOf([]);
  const done = await runStoreWork("install", first.id, async (focus) => {
    const installed = await readInstalled(catalog);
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
 * runs nothing, and the tool the server serves runs the project's own step.
 */
export function createInstallModulesTool(
  install: ModuleInstaller,
  readInstalled: InstalledReader = readInstalledModules,
) {
  return defineTool({
    name: "mockup_install_modules",
    title: "Install the modules of a mockup",
    description:
      "Installs the catalog modules mockup `mockup` lists that the project does not have, each with the project's own install command: `ajs project modules add <package>` in a project with an antelope.config.ts, `pnpm add <package>` in an embedded one, whose host passes its modules to `createRuntime`. It changes the project's configuration and node_modules, so ASK THE USER first: name the modules (`mockup_module_catalog` lists them with their packages, and `mockup_write_spec` warns of each missing one with its command) and pass `approved: true` only after the user said yes. With `approved` false or absent nothing runs and the call is refused. The installs run as the module store's one operation, so the Modules page and the mockup's module store refuse another while they run, and the call is refused, nothing installed, while the store is busy. A module the project already runs is left alone, and one antelope.config.ts declares but the backend does not run is reported, not reinstalled: its warning says how to enable or start it. While antelope.config.ts does not load, no module it may declare is installed, and `detail` holds the file's error. Answers `{ ok, modules: [{ id, package, outcome, command?, afterward?, detail? }], next? }`, `outcome` being `installed` (with `afterward`, what is left to do before it loads: restart the backend, and in an embedded project first add the package to the `modules` map of `createRuntime`), `failed` (with the command's last output as `detail`), `skipped` or `running`. An installed module registers its pages, settings and tenancy when it loads, which is what the mockup then reads. Needs Full access.",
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
      return withMockup(mockup, (name) =>
        installMissing(name, install, readInstalled),
      );
    },
  });
}

/** `mockup_install_modules`: installs the modules a mockup lists that the project lacks, once the user approved. */
export const mockupInstallModulesTool =
  createInstallModulesTool(runModuleInstall);
