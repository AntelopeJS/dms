import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { z } from "zod";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isToolAllowed } from "../../../mcp/access";
import {
  createInstallModulesTool,
  createModuleInstaller,
} from "../../../mcp/tools";
import {
  defaultMockupsDir,
  type InstallStep,
  installStep,
  type ProjectKind,
  readInstalledModules,
  readProjectKind,
} from "../../../mockup";
import {
  currentOperation,
  isStoreOperationRunning,
  modulesVersion,
  runStoreWork,
} from "../../../store";
import {
  answer,
  mockupTool,
  NAME,
  run,
  useWorkspace,
  writeAnswerSchema,
} from "../../helpers/mockup-mcp";
import { stubCore } from "../../helpers/stub-core";

const write = mockupTool("mockup_write_spec");
const registered = mockupTool("mockup_install_modules");

const answerSchema = z.object({
  ok: z.boolean(),
  modules: z.array(
    z.object({
      id: z.string(),
      package: z.string(),
      outcome: z.enum(["installed", "failed", "skipped", "running"]),
      command: z.string().optional(),
      afterward: z.string().optional(),
      detail: z.string().optional(),
    }),
  ),
  next: z.string().optional(),
});

async function mockupListing(modules: string[]): Promise<void> {
  await write.call({
    mockup: NAME,
    spec: {
      version: 1,
      modules: [...modules, { id: "fleet", title: "Fleet" }],
      pages: [{ id: "home", title: "Home", tree: [] }],
    },
  });
}

/** An installer that records the commands it was asked to run and fails for `failing`. */
function recorder(failing: string[] = []) {
  const ran: string[] = [];
  return {
    ran,
    install: async ({ command }: InstallStep) => {
      ran.push(command);
      if (failing.includes(command)) {
        throw Object.assign(new Error("exit 1"), {
          stderr: `cannot run ${command}`,
        });
      }
    },
  };
}

/** Reads the project's modules as the tool does, in a project of kind `kind`. */
function readAs(kind: ProjectKind): typeof readInstalledModules {
  return async (catalog) => ({
    ...(await readInstalledModules(catalog)),
    projectKind: kind,
  });
}

/** `mockup_install_modules` in a standalone project, over `install`. */
function standaloneTool(
  install: Parameters<typeof createInstallModulesTool>[0],
) {
  return createInstallModulesTool(install, readAs("standalone"));
}

describe("[unit] mockup_install_modules", () => {
  useWorkspace();

  it("changes the project's configuration, so MCP mode does not serve it (fails when the tool is read or builder)", () => {
    expect(registered.effect).to.equal("project");
    expect(isToolAllowed(registered, "safe")).to.equal(false);
    expect(isToolAllowed(registered, "full")).to.equal(true);
  });

  it("refuses without approved: true and runs no command, for approved false, absent or not a boolean (fails when an unapproved call installs)", async () => {
    await mockupListing(["mailing", "media"]);
    const { ran, install } = recorder();
    const tool = standaloneTool(install);

    const unapproved: JsonValue[] = [
      { mockup: NAME, approved: false },
      { mockup: NAME },
      { mockup: NAME, approved: "true" },
      { mockup: NAME, approved: 1 },
    ];
    for (const args of unapproved) {
      const refused = await run(tool, args);
      expect(refused.isError, JSON.stringify(args)).to.equal(true);
    }
    expect(ran).to.deep.equal([]);
  });

  it("says in the refusal that the user must be asked (fails when the refusal gives the agent no way forward)", async () => {
    const { install } = recorder();
    const refused = await run(standaloneTool(install), {
      mockup: NAME,
      approved: false,
    });

    expect(refused.text).to.contain("approved: true");
    expect(refused.text).to.contain("ask");
  });

  it("installs each catalog module the spec lists that the project lacks, once approved, and leaves a custom module alone (fails when a module is skipped, installed twice, or a custom module is passed to ajs)", async () => {
    await mockupListing(["mailing", "media"]);
    const { ran, install } = recorder();
    const result = await run(standaloneTool(install), {
      mockup: NAME,
      approved: true,
    });

    expect(result.isError, result.text).to.equal(false);
    expect(ran).to.deep.equal([
      "ajs project modules add @antelopejs/dms-mailing",
      "ajs project modules add @antelopejs/dms-media",
    ]);
    const parsed = answerSchema.parse(JSON.parse(result.text));
    expect(parsed.ok).to.equal(true);
    expect(parsed.modules).to.deep.equal([
      {
        id: "mailing",
        package: "@antelopejs/dms-mailing",
        outcome: "installed",
        command: "ajs project modules add @antelopejs/dms-mailing",
        afterward: "restart the backend",
      },
      {
        id: "media",
        package: "@antelopejs/dms-media",
        outcome: "installed",
        command: "ajs project modules add @antelopejs/dms-media",
        afterward: "restart the backend",
      },
    ]);
    expect(parsed.next).to.contain("`afterward`");
  });

  it("runs `pnpm add` in an embedded project and says to add the package to the `createRuntime` modules map (fails when an embedded project is sent `ajs project modules add`, which does not apply to it)", async () => {
    await mockupListing(["mailing"]);
    const { ran, install } = recorder();
    const result = await run(
      createInstallModulesTool(install, readAs("embedded")),
      {
        mockup: NAME,
        approved: true,
      },
    );

    expect(result.isError, result.text).to.equal(false);
    expect(ran).to.deep.equal(["pnpm add @antelopejs/dms-mailing"]);
    const [mailing] = answerSchema.parse(JSON.parse(result.text)).modules;
    expect(mailing?.command).to.equal("pnpm add @antelopejs/dms-mailing");
    expect(mailing?.afterward).to.contain(
      "`'@antelopejs/dms-mailing': {}` to the `modules` map the host passes to `createRuntime`",
    );
    expect(result.text).not.to.contain("ajs project");
  });

  it("reports a module whose install fails with the command's output, and still tries the others (fails when one failure hides the rest or the answer reports ok)", async () => {
    await mockupListing(["mailing", "media"]);
    const { ran, install } = recorder([
      "ajs project modules add @antelopejs/dms-mailing",
    ]);
    const result = await run(standaloneTool(install), {
      mockup: NAME,
      approved: true,
    });

    expect(result.isError).to.equal(true);
    expect(ran).to.have.length(2);
    const parsed = answerSchema.parse(JSON.parse(result.text));
    expect(parsed.ok).to.equal(false);
    expect(parsed.modules.map((entry) => entry.outcome)).to.deep.equal([
      "failed",
      "installed",
    ]);
    expect(parsed.modules[0]?.detail).to.contain(
      "cannot run ajs project modules add @antelopejs/dms-mailing",
    );
  });

  it("runs nothing for a mockup that lists no catalog module, and refuses an unknown mockup (fails when it installs without a spec)", async () => {
    const { ran, install } = recorder();
    const tool = standaloneTool(install);
    await mockupListing([]);

    const none = await run(tool, { mockup: NAME, approved: true });
    const unknown = await run(tool, {
      mockup: "no-such-mockup",
      approved: true,
    });

    expect(answerSchema.parse(JSON.parse(none.text)).modules).to.deep.equal([]);
    expect(unknown.isError).to.equal(true);
    expect(ran).to.deep.equal([]);
  });
});

/** A promise a test settles by hand. */
function deferred() {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { released, release };
}

describe("[unit] mockup_install_modules and the module store's operations", () => {
  useWorkspace();

  it("runs its installs as the store's one operation, so a store operation started meanwhile is refused, and frees the store and tells the mockups to read their modules again when it ends (fails when the tool installs outside the store's queue and its busy flag)", async () => {
    await mockupListing(["mailing", "media"]);
    const blocked = deferred();
    const entered = deferred();
    const started = modulesVersion();
    const tool = standaloneTool(async (step) => {
      if (step.command.endsWith("@antelopejs/dms-media")) {
        entered.release();
        await blocked.released;
      }
    });

    const running = run(tool, { mockup: NAME, approved: true });
    await entered.released;
    const during = currentOperation();
    const flag = isStoreOperationRunning();
    const storeStart = await runStoreWork("install", "database", () =>
      Promise.resolve("ran"),
    );
    blocked.release();
    const result = await running;

    expect(during).to.deep.include({ kind: "install", moduleId: "media" });
    expect(flag).to.equal(true);
    expect(storeStart.ran).to.equal(false);
    expect(result.isError, result.text).to.equal(false);
    expect(currentOperation()).to.equal(undefined);
    expect(isStoreOperationRunning()).to.equal(false);
    expect(modulesVersion()).to.be.above(started);
  });

  it("is refused, nothing installed, while a store operation runs, and runs again once it ends (fails when the tool installs over a running store operation)", async () => {
    await mockupListing(["mailing"]);
    const blocked = deferred();
    const entered = deferred();
    const { ran, install } = recorder();
    const tool = standaloneTool(install);

    const storeWork = runStoreWork("update", "media", async () => {
      entered.release();
      await blocked.released;
    });
    await entered.released;
    const refused = await run(tool, { mockup: NAME, approved: true });
    blocked.release();
    await storeWork;
    const after = await run(tool, { mockup: NAME, approved: true });

    expect(refused.isError).to.equal(true);
    expect(refused.text).to.contain("busy");
    expect(refused.text).to.contain("update on media");
    expect(ran).to.deep.equal([
      "ajs project modules add @antelopejs/dms-mailing",
    ]);
    expect(after.isError, after.text).to.equal(false);
  });

  it("frees the store when an install throws, and a second store operation then runs (fails when a failed install leaves the store busy for good)", async () => {
    await mockupListing(["mailing"]);
    const tool = standaloneTool(() => {
      throw new Error("exit 1");
    });

    const failed = await run(tool, { mockup: NAME, approved: true });
    const next = await runStoreWork("install", "media", () =>
      Promise.resolve("ran"),
    );

    expect(failed.isError).to.equal(true);
    expect(currentOperation()).to.equal(undefined);
    expect(next).to.deep.equal({ ran: true, value: "ran" });
  });
});

describe("[unit] mockup_install_modules runs a fixed command per project kind", () => {
  it("reads a project with an antelope.config.ts as standalone and one without as embedded (fails when an embedded project is taken for one the `ajs` CLI runs)", async () => {
    const standalone = await mkdtemp(join(tmpdir(), "dms-standalone-"));
    const embedded = await mkdtemp(join(tmpdir(), "dms-embedded-"));
    await writeFile(
      join(standalone, "antelope.config.ts"),
      "export default {};",
    );
    await writeFile(join(embedded, "package.json"), "{}");

    expect(await readProjectKind(standalone)).to.equal("standalone");
    expect(await readProjectKind(embedded)).to.equal("embedded");
  });

  it("runs `pnpm add <package>` in an embedded project, the package one argument (fails when an embedded project runs `ajs`, or a package name adds arguments)", async () => {
    const calls: Array<readonly string[]> = [];
    const install = createModuleInstaller((_manager, args) => {
      calls.push(args);
      return Promise.resolve({ stdout: "", stderr: "" });
    });

    await install(installStep("@antelopejs/dms-lang", "embedded"));
    await install(installStep("@antelopejs/dms-lang --save-dev", "embedded"));

    expect(calls).to.deep.equal([
      ["add", "@antelopejs/dms-lang"],
      ["add", "@antelopejs/dms-lang --save-dev"],
    ]);
  });

  it("passes the package as one argument of `ajs project modules add` in a standalone project, whatever it holds, and never splits it on spaces (fails when a package name adds arguments to the command)", async () => {
    const calls: Array<{ manager: string; args: readonly string[] }> = [];
    const install = createModuleInstaller((manager, args) => {
      calls.push({ manager, args });
      return Promise.resolve({ stdout: "", stderr: "" });
    });

    await install(installStep("@antelopejs/dms-lang", "standalone"));
    await install(
      installStep(
        "@antelopejs/dms-lang --registry=https://example.invalid",
        "standalone",
      ),
    );

    expect(calls).to.deep.equal([
      {
        manager: "pnpm",
        args: [
          "exec",
          "ajs",
          "project",
          "modules",
          "add",
          "@antelopejs/dms-lang",
        ],
      },
      {
        manager: "pnpm",
        args: [
          "exec",
          "ajs",
          "project",
          "modules",
          "add",
          "@antelopejs/dms-lang --registry=https://example.invalid",
        ],
      },
    ]);
  });
});

describe("[unit] mockup_install_modules over a broken spec.json", () => {
  useWorkspace();

  it("refuses a spec.json that is not a JSON object, and installs nothing (fails when it answers ok over a spec it could not read)", async () => {
    await mockupListing(["mailing"]);
    const { ran, install } = recorder();
    for (const broken of ['{ "modules": ["mailing"', "[]"]) {
      await writeFile(join(defaultMockupsDir(), NAME, "spec.json"), broken);
      const refused = await run(standaloneTool(install), {
        mockup: NAME,
        approved: true,
      });
      expect(refused.isError, broken).to.equal(true);
      expect(refused.text).to.contain("is not a JSON object");
    }
    expect(ran).to.deep.equal([]);
  });
});

describe("[unit] mockup_install_modules over an antelope.config.ts that does not load", () => {
  useWorkspace();
  const CONFIG_ERROR = "FLEET_API_KEY is not set";
  let project: string;
  let restoreCore: () => void;

  before(async () => {
    project = await mkdtemp(join(tmpdir(), "dms-broken-config-"));
    await writeFile(join(project, "antelope.config.ts"), "export default {};");
    restoreCore = await stubCore(
      () => Promise.reject(new Error(CONFIG_ERROR)),
      { projectPath: project },
    );
  });

  after(async () => {
    restoreCore();
    await rm(project, { recursive: true, force: true });
  });

  it("runs no install command and answers the config's error for the module (fails when an unreadable config is taken for a project without the module)", async () => {
    await mockupListing(["mailing"]);
    const { ran, install } = recorder();
    const result = await run(createInstallModulesTool(install), {
      mockup: NAME,
      approved: true,
    });

    expect(ran).to.deep.equal([]);
    const [mailing] = answerSchema.parse(JSON.parse(result.text)).modules;
    expect(mailing?.outcome).to.equal("skipped");
    expect(mailing?.detail).to.contain(CONFIG_ERROR);
  });

  it("warns that the config does not load, with its error, and names no install command (fails when the warning says the project does not have the module)", async () => {
    const { warnings } = await answer(
      write,
      {
        mockup: NAME,
        spec: {
          version: 1,
          modules: ["mailing"],
          pages: [{ id: "home", title: "Home", tree: [] }],
        },
      },
      writeAnswerSchema,
    );
    const warning = warnings.find((entry) => entry.path === "/modules/0");

    expect(warning?.message).to.contain(CONFIG_ERROR);
    expect(`${warning?.message} ${warning?.fix}`).not.to.match(
      /does not have|modules add|mockup_install_modules/,
    );
  });
});
