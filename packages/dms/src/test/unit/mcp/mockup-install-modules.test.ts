import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { z } from "zod";
import { isToolAllowed } from "../../../mcp/access";
import { createInstallModulesTool } from "../../../mcp/tools/mockup-install-modules";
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
