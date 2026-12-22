import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ImplementInterface } from "@antelopejs/interface-core";
import {
  DestroyModule,
  ListModuleDeclarations,
  LoadModule,
  type ModuleDeclaration,
  StopModule,
} from "@antelopejs/interface-core/modules";
import { GetRuntimeInfo } from "@antelopejs/interface-core/runtime";
import { expect } from "chai";
import {
  buildStoreInstallations,
  buildStoreListing,
  onModulesChanged,
  runStoreWork,
  startStoreOperation,
  type StoreInstallation,
  type StoreListing,
  type StoreOperationKind,
} from "../../../store";
import { HARNESS_MODULES } from "../../helpers/harness-modules";
import { recordNpm, type RecordingNpm } from "../../helpers/recording-npm";

const SETUP_TIMEOUT_MS = 30_000;
const WORKING_COPIES = new Map([
  ["installations-saas", { name: "@antelopejs/dms-saas", version: "0.9.0" }],
  ["installations-api", { name: "@antelopejs/dms-api" }],
]);

function npmEntry(
  name: string,
  version: string,
  disabled?: boolean,
): ModuleDeclaration {
  return {
    source: { type: "package", package: `@antelopejs/${name}`, version },
    disabled,
  };
}

const DECLARED_AND_RUNNING = {
  mongodb: npmEntry("dms-lang", "^1.0.0"),
  "auth-jwt": npmEntry("dms-mailing", "^2.0.0"),
} satisfies Partial<Record<keyof typeof HARNESS_MODULES, ModuleDeclaration>>;

const DECLARED = {
  ...DECLARED_AND_RUNNING,
  "@antelopejs/dms-media": npmEntry("dms-media", "^3.0.0", true),
  "@antelopejs/dms-database": npmEntry("dms-database", "^4.0.0"),
  "@antelopejs/dms-marketing": npmEntry("dms-marketing", "^5.0.0"),
} satisfies Record<string, ModuleDeclaration>;

async function captureOutcome<T>(
  read: () => Promise<T>,
): Promise<() => Promise<T>> {
  try {
    const value = await read();
    return () => Promise.resolve(value);
  } catch (error) {
    return () => Promise.reject(error);
  }
}

async function runToItsEnd(
  kind: StoreOperationKind,
  id: string,
): Promise<void> {
  let stop = (): void => undefined;
  const ended = new Promise<void>((resolve) => {
    stop = onModulesChanged(resolve);
  });
  try {
    await startStoreOperation(kind, id);
    await ended;
  } finally {
    stop();
  }
}

async function installationsMatchingTheListing(): Promise<
  Map<string, StoreInstallation>
> {
  const listing = await buildStoreListing();
  const { modules } = await buildStoreInstallations();
  expect(modules).to.deep.equal(
    listing.modules.map(({ id, state, installedVersion }) => ({
      id,
      state,
      installedVersion,
    })),
  );
  return new Map(modules.map((module) => [module.id, module]));
}

const stateOfAi = ({ busy, modules }: StoreListing) => ({
  busy,
  state: modules.find(({ id }) => id === "ai")?.state,
});

async function loadWorkingCopies(folder: string): Promise<void> {
  for (const [id, manifest] of WORKING_COPIES) {
    const localPath = path.join(folder, id);
    await mkdir(localPath);
    await writeFile(
      path.join(localPath, "package.json"),
      JSON.stringify({ ...manifest, main: "index.js" }),
    );
    await writeFile(path.join(localPath, "index.js"), "");
    await LoadModule(id, { source: { type: "local", path: localPath } }, true);
  }
}

const UNDER_OPERATION = [
  [
    "a declared module",
    { id: "marketing", state: "busy", installedVersion: "^5.0.0" },
  ],
  [
    "a module that is not installed yet",
    { id: "ai", state: "busy", installedVersion: undefined },
  ],
  [
    "a working copy whose manifest has no version",
    { id: "api", state: "busy", installedVersion: undefined },
  ],
] satisfies [string, StoreInstallation][];

describe("[unit] store/listing — the installation view gives each module the state the full listing gives it", () => {
  let declarations: () => Promise<Record<string, ModuleDeclaration>>;
  let restoreCore = (): void => undefined;
  let npm: RecordingNpm;
  let folder: string;

  before(async function () {
    this.timeout(SETUP_TIMEOUT_MS);
    const realDeclarations = await captureOutcome(ListModuleDeclarations);
    const realInfo = await GetRuntimeInfo();
    declarations = async () => DECLARED;
    ImplementInterface(
      { ListModuleDeclarations, GetRuntimeInfo },
      {
        ListModuleDeclarations: () => declarations(),
        GetRuntimeInfo: async () => ({ ...realInfo, dev: true }),
      },
    );
    restoreCore = () => {
      ImplementInterface(
        { ListModuleDeclarations, GetRuntimeInfo },
        {
          ListModuleDeclarations: realDeclarations,
          GetRuntimeInfo: async () => realInfo,
        },
      );
    };
    npm = await recordNpm();
    folder = await mkdtemp(path.join(tmpdir(), "dms-store-installations-"));
    await loadWorkingCopies(folder);
    await runToItsEnd("update", "mailing");
    await runToItsEnd("install", "automation");
  });

  beforeEach(() => {
    declarations = async () => DECLARED;
  });

  after(async () => {
    for (const id of WORKING_COPIES.keys()) {
      await StopModule(id);
      await DestroyModule(id);
    }
    await npm.restore();
    restoreCore();
    await rm(folder, { recursive: true, force: true });
  });

  it("covers a module that runs, a paused one, one that did not start, one in error, a failed install, a working copy and one that is not installed", async () => {
    const byId = await installationsMatchingTheListing();

    const expected: StoreInstallation[] = [
      {
        id: "lang",
        state: "active",
        installedVersion: HARNESS_MODULES.mongodb,
      },
      { id: "media", state: "disabled", installedVersion: "^3.0.0" },
      { id: "database", state: "pending", installedVersion: "^4.0.0" },
      {
        id: "mailing",
        state: "error",
        installedVersion: HARNESS_MODULES["auth-jwt"],
      },
      { id: "automation", state: "error", installedVersion: undefined },
      { id: "saas", state: "active", installedVersion: "0.9.0" },
      { id: "api", state: "active", installedVersion: undefined },
      { id: "ai", state: "available", installedVersion: undefined },
    ];
    expect(expected.map(({ id }) => byId.get(id))).to.deep.equal(expected);
  });

  for (const [title, expected] of UNDER_OPERATION) {
    it(`covers an operation running on ${title}`, async () => {
      const work = await runStoreWork(
        "update",
        expected.id,
        installationsMatchingTheListing,
      );

      expect(work.ran && work.value.get(expected.id)).to.deep.equal(expected);
    });
  }

  it("covers a config file that cannot be read: only the working copies stay installed", async () => {
    declarations = () => Promise.reject(new Error("Unexpected token"));

    const byId = await installationsMatchingTheListing();

    const installed = [...byId.values()].filter(
      ({ state, installedVersion }) =>
        state === "active" || installedVersion !== undefined,
    );
    expect(installed.map(({ id }) => id)).to.have.members(["saas", "api"]);
  });

  it("shows a module still busy in a listing read that outlives its install, and installed in the next one", async () => {
    const configAsked = Promise.withResolvers<void>();
    const configBeforeInstall =
      Promise.withResolvers<Record<string, ModuleDeclaration>>();
    declarations = () => {
      configAsked.resolve();
      return configBeforeInstall.promise;
    };

    const work = await runStoreWork("install", "ai", async () => {
      const read = buildStoreListing();
      await configAsked.promise;
      return { read };
    });
    declarations = async () => ({
      ...DECLARED,
      "@antelopejs/dms-assistant": npmEntry("dms-assistant", "^6.0.0"),
    });
    configBeforeInstall.resolve(DECLARED);

    expect(work.ran && stateOfAi(await work.value.read)).to.deep.equal({
      busy: true,
      state: "busy",
    });
    expect(stateOfAi(await buildStoreListing())).to.deep.equal({
      busy: false,
      state: "pending",
    });
  });

  it("runs no npm", async () => {
    const before = await npm.runs();

    await buildStoreInstallations();

    expect(await npm.runs()).to.deep.equal(before);
  });
});
