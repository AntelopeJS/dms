import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { z } from "zod";
import { isToolAllowed } from "../../../mcp/access";
import {
  createInstallModulesTool,
  createModuleInstaller,
} from "../../../mcp/tools/mockup-install-modules";
import { currentOperation, modulesVersion, runStoreWork } from "../../../store";
import { isStoreOperationRunning } from "../../../store/activity";
import { mockupTool, NAME, run, useWorkspace } from "../../helpers/mockup-mcp";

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

/** An installer that records what it was asked to add and fails for `failing`. */
function recorder(failing: string[] = []) {
  const ran: string[] = [];
  return {
    ran,
    install: async (packageName: string) => {
      ran.push(packageName);
      if (failing.includes(packageName)) {
        throw Object.assign(new Error("exit 1"), {
          stderr: `cannot add ${packageName}`,
        });
      }
    },
  };
}

describe("[unit] mockup_install_modules", () => {
  useWorkspace();

  it("changes the project's configuration, so Safe mode does not serve it (fails when the tool is read or builder)", () => {
    expect(registered.effect).to.equal("project");
    expect(isToolAllowed(registered, "safe")).to.equal(false);
    expect(isToolAllowed(registered, "full")).to.equal(true);
  });

  it("refuses without approved: true and runs no command, for approved false, absent or not a boolean (fails when an unapproved call installs)", async () => {
    await mockupListing(["mailing", "media"]);
    const { ran, install } = recorder();
    const tool = createInstallModulesTool(install);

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
    const refused = await run(createInstallModulesTool(install), {
      mockup: NAME,
      approved: false,
    });

    expect(refused.text).to.contain("approved: true");
    expect(refused.text).to.contain("ask");
  });

  it("installs each catalog module the spec lists that the project lacks, once approved, and leaves a custom module alone (fails when a module is skipped, installed twice, or a custom module is passed to ajs)", async () => {
    await mockupListing(["mailing", "media"]);
    const { ran, install } = recorder();
    const result = await run(createInstallModulesTool(install), {
      mockup: NAME,
      approved: true,
    });

    expect(result.isError, result.text).to.equal(false);
    expect(ran).to.deep.equal([
      "@antelopejs/dms-mailing",
      "@antelopejs/dms-media",
    ]);
    const parsed = answerSchema.parse(JSON.parse(result.text));
    expect(parsed.ok).to.equal(true);
    expect(parsed.modules).to.deep.equal([
      {
        id: "mailing",
        package: "@antelopejs/dms-mailing",
        outcome: "installed",
        command: "ajs project modules add @antelopejs/dms-mailing",
      },
      {
        id: "media",
        package: "@antelopejs/dms-media",
        outcome: "installed",
        command: "ajs project modules add @antelopejs/dms-media",
      },
    ]);
    expect(parsed.next).to.contain("Restart the backend");
  });

  it("reports a module whose install fails with the command's output, and still tries the others (fails when one failure hides the rest or the answer reports ok)", async () => {
    await mockupListing(["mailing", "media"]);
    const { ran, install } = recorder(["@antelopejs/dms-mailing"]);
    const result = await run(createInstallModulesTool(install), {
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
      "cannot add @antelopejs/dms-mailing",
    );
  });

  it("runs nothing for a mockup that lists no catalog module, and refuses an unknown mockup (fails when it installs without a spec)", async () => {
    const { ran, install } = recorder();
    const tool = createInstallModulesTool(install);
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
    const tool = createInstallModulesTool(async (packageName) => {
      if (packageName === "@antelopejs/dms-media") {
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
    const tool = createInstallModulesTool(install);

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
    expect(ran).to.deep.equal(["@antelopejs/dms-mailing"]);
    expect(after.isError, after.text).to.equal(false);
  });

  it("frees the store when an install throws, and a second store operation then runs (fails when a failed install leaves the store busy for good)", async () => {
    await mockupListing(["mailing"]);
    const tool = createInstallModulesTool(() => {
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

describe("[unit] mockup_install_modules runs a fixed command", () => {
  it("passes the package as one argument of `ajs project modules add`, whatever it holds, and never splits it on spaces (fails when a package name adds arguments to the command)", async () => {
    const calls: Array<{ manager: string; args: readonly string[] }> = [];
    const install = createModuleInstaller((manager, args) => {
      calls.push({ manager, args });
      return Promise.resolve({ stdout: "", stderr: "" });
    });

    await install("@antelopejs/dms-lang");
    await install("@antelopejs/dms-lang --registry=https://example.invalid");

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
