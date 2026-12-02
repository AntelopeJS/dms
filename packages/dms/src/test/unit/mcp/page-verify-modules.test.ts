import { expect } from "chai";
import { mockupModuleFailures } from "../../../mcp/page-verify";
import { uninstalledModuleFailures } from "../../../mockup";
import type { RuntimeModule, StoreDeclaration } from "../../../store";
import { NAME, mockupTool, useWorkspace } from "../../helpers/mockup-mcp";

const write = mockupTool("mockup_write_spec");

const SAAS = "@antelopejs/dms-saas";
const MAILING = "@antelopejs/dms-mailing";
const SAAS_ONLY = [{ id: "saas", package: SAAS }];

function declared(packageName: string, disabled = false): StoreDeclaration {
  return { key: packageName, package: packageName, range: "^1.0.0", disabled };
}

function running(packageName: string, isPackageSource: boolean): RuntimeModule {
  return {
    id: packageName,
    packageName,
    isPackageSource,
    status: "active",
    localPath: "/work/module",
  };
}

describe("[unit] page_verify mockup modules", () => {
  useWorkspace();

  it("fails a mockup whose catalog module the project lacks (fails when page_verify passes a page built without the mockup's modules)", async () => {
    await write.call({
      mockup: NAME,
      spec: {
        version: 1,
        modules: ["saas", { id: "fleet", title: "Fleet" }],
        pages: [{ id: "home", title: "Home", tree: [] }],
      },
    });

    const failures = await mockupModuleFailures(NAME);

    expect(failures).to.have.length(1);
    expect(failures[0]).to.contain(
      `modules: the mockup installs saas (${SAAS}), which the project does not have: run `,
    );
  });

  it("fails nothing for a mockup that installs no catalog module, or that the verifier cannot read", async () => {
    await write.call({
      mockup: NAME,
      spec: {
        version: 1,
        modules: [{ id: "fleet", title: "Fleet" }],
        pages: [{ id: "home", title: "Home", tree: [] }],
      },
    });

    expect(await mockupModuleFailures(NAME)).to.deep.equal([]);
    expect(await mockupModuleFailures("no-such-mockup")).to.deep.equal([]);
  });

  it("counts a module running from npm or a working copy as installed, and words what to do for one the project lacks, disables or does not start (fails when a module that does not run passes)", () => {
    const failures = (
      declarations: [string, StoreDeclaration][],
      runtime: RuntimeModule[] = [],
    ) =>
      uninstalledModuleFailures(SAAS_ONLY, {
        declarations: new Map(declarations),
        runtime,
        projectKind: "standalone",
      });
    const installs = `modules: the mockup installs saas (${SAAS})`;

    expect(failures([], [running(SAAS, true)])).to.deep.equal([]);
    expect(failures([], [running(SAAS, false)])).to.deep.equal([]);
    expect(failures([], [running(MAILING, true)])).to.deep.equal([
      `${installs}, which the project does not have: run \`ajs project modules add ${SAAS}\` in the project, then restart the backend`,
    ]);
    expect(failures([["saas", declared(SAAS, true)]])).to.deep.equal([
      `${installs}, which antelope.config.ts disables: enable it from the Modules page or in antelope.config.ts, then restart the backend`,
    ]);
    expect(failures([["saas", declared(SAAS)]])).to.deep.equal([
      `${installs}, which antelope.config.ts declares but the backend does not run: read the backend log for why it did not start`,
    ]);
  });

  it("names `pnpm add` and the `createRuntime` modules map for an embedded project, never `ajs project modules add` (fails when an embedded project is told to run a command that does not apply to it)", () => {
    const [failure] = uninstalledModuleFailures(SAAS_ONLY, {
      declarations: new Map(),
      runtime: [],
      projectKind: "embedded",
    });

    expect(failure).to.equal(
      `modules: the mockup installs saas (${SAAS}), which the project does not have: run \`pnpm add ${SAAS}\` in the project, then add \`'${SAAS}': {}\` to the \`modules\` map the host passes to \`createRuntime\`, restart the backend, then rebuild the dashboard with \`pnpm frontend:build\` and restart \`pnpm frontend:start\``,
    );
    expect(failure).not.to.contain("ajs project");
  });
});
