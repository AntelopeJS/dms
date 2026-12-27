import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ImplementInterface } from "@antelopejs/interface-core";
import { GetModuleInfo, LoadModule } from "@antelopejs/interface-core/modules";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { expect } from "chai";
import {
  describeRuntimeModule,
  implementedInterfaces,
  installDependency,
  pinnedDefinition,
  startDefinition,
  unloadStoreModule,
  type StoreDependencyChoice,
} from "../../store";
import { defined } from "../helpers/defined";

const MODULE = "store-definitions";
const DATABASE = "@antelopejs/interface-database";
const CONNECTIONS = [
  { interface: DATABASE, source: "mongodb" },
  { interface: DATABASE, source: "mongodb", id: "analytics" },
];
const PROVIDER = "@acme/store-provider";
const INTERFACE = "@acme/interface-store";
const OTHER_INTERFACE = "@acme/interface-store-other";
const EXPORT_PRIORITY = { "@acme/interface-x": 7 };

/** What installing a module that needs both interfaces picks: {@link PROVIDER} for each. */
function picked(
  configs: StoreDependencyChoice["config"][] = [],
  installedDependencies: string[] = [],
) {
  return {
    catalogEntry: {
      id: "consumer",
      package: "@acme/store-consumer",
      icon: "i-ph-cube",
      category: "content",
    },
    projectPath: process.cwd(),
    key: "consumer",
    dependencies: [INTERFACE, OTHER_INTERFACE].map(
      (interfacePackage, index) => ({
        interfacePackage,
        package: PROVIDER,
        config: configs[index],
      }),
    ),
    installedDependencies,
  };
}

describe("[integration] what the module store loads a module with", () => {
  let folder: string;

  before(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "store-definitions-"));
    await writeFile(
      path.join(folder, "package.json"),
      JSON.stringify({ name: MODULE, version: "1.0.0", main: "index.js" }),
    );
    await writeFile(path.join(folder, "index.js"), "");
  });

  after(async () => {
    await unloadStoreModule(MODULE);
    await unloadStoreModule(PROVIDER);
    await rm(folder, { recursive: true, force: true });
  });

  it("puts a module back with its named connections and its priority after a failed operation (fails when only the providers are kept)", async () => {
    await LoadModule(
      MODULE,
      {
        source: { type: "local", path: folder },
        connections: CONNECTIONS,
        exportPriority: EXPORT_PRIORITY,
      },
      true,
    );
    const pinned = defined(await pinnedDefinition(MODULE));
    await unloadStoreModule(MODULE);
    await LoadModule(MODULE, pinned, true);

    const { connections, exportPriority } = await GetModuleInfo(MODULE);
    expect(connections).to.have.deep.members(CONNECTIONS);
    expect(exportPriority).to.deep.equal(EXPORT_PRIORITY);
  });

  it("starts a module with the named connections and the priority of its entry (fails when only the providers are read)", async () => {
    const project = path.join(folder, "project");
    await mkdir(project);
    await writeFile(
      path.join(project, "package.json"),
      JSON.stringify({ name: "project", version: "1.0.0" }),
    );
    const entry = {
      source: { type: "package", package: "@acme/m", version: "^1.0.0" },
      disabled: true,
      importOverrides: CONNECTIONS,
      exportPriority: EXPORT_PRIORITY,
    };
    await writeFile(
      path.join(project, "antelope.config.ts"),
      `export default ${JSON.stringify({ name: "project", modules: { m: entry } })};`,
    );
    const real = await GetRuntimeInfo();
    ImplementInterface(
      { GetRuntimeInfo },
      { GetRuntimeInfo: async () => ({ ...real, projectPath: project }) },
    );
    try {
      const { connections, exportPriority } = await startDefinition("m");
      expect(connections).to.deep.equal(CONNECTIONS);
      expect(exportPriority).to.deep.equal(EXPORT_PRIORITY);
    } finally {
      ImplementInterface(
        { GetRuntimeInfo },
        { GetRuntimeInfo: async () => real },
      );
    }
  });

  async function runProvider(disabledExports: string[]): Promise<void> {
    const local = path.join(folder, "provider");
    await mkdir(local, { recursive: true });
    await writeFile(
      path.join(local, "package.json"),
      JSON.stringify({
        name: PROVIDER,
        version: "1.0.0",
        main: "index.js",
        antelopeJs: { implements: [INTERFACE, OTHER_INTERFACE] },
      }),
    );
    await writeFile(path.join(local, "index.js"), "");
    await unloadStoreModule(PROVIDER);
    await LoadModule(
      PROVIDER,
      { source: { type: "local", path: local }, disabledExports },
      true,
    );
  }

  it("installs one package for two missing interfaces (fails when the second loads it again)", async () => {
    await runProvider([]);
    const context = picked([], [PROVIDER]);
    const [, second] = context.dependencies;

    await installDependency(context, OTHER_INTERFACE, defined(second));

    expect(context.installedDependencies).to.deep.equal([PROVIDER]);
  });

  it("refuses two configs for one package (fails when one of them is dropped)", async () => {
    const context = picked([{ pool: 1 }, { pool: 2 }]);
    const refusal = await installDependency(
      context,
      INTERFACE,
      defined(context.dependencies[0]),
    ).then(
      () => undefined,
      (error: unknown) => String(error),
    );
    expect(refusal).to.contain("two different configs");
  });

  it("counts no interface a running module's entry turns off (fails when only its package.json is read)", async () => {
    await runProvider([OTHER_INTERFACE]);
    const provider = defined(await describeRuntimeModule(PROVIDER));

    const implemented = await implementedInterfaces([provider]);

    expect(implemented.has(INTERFACE)).to.equal(true);
    expect(implemented.has(OTHER_INTERFACE)).to.equal(false);
  });
});
