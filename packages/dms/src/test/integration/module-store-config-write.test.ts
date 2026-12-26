import { chmod, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ModuleDeclaration } from "@antelopejs/interface-core/modules";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { parseBody } from "../helpers/parse-body";
import { recordNpm, type RecordingNpm } from "../helpers/recording-npm";
import { REPLICA_SECRET, ReplicaProcess } from "../helpers/replica-process";
import {
  publishReleases,
  RANGE,
  runStoreOperation,
  signInStoreOwner,
} from "../helpers/store-platform";

const BOOT_TIMEOUT_MS = 240_000;
const OPERATION_TIMEOUT_MS = 60_000;
const NO_PROVISIONING_HOLD_MS = 0;
const READ_ONLY = 0o444;
const SETUP_TOKEN = "store-config-write-setup-token-0123456789";
const INTERFACE = "@antelopejs/interface-dms";

/** The catalog module each operation runs on, all in one platform. */
const TARGETS = {
  install: "lang",
  enable: "media",
  disable: "mailing",
  update: "marketing",
  uninstall: "saas",
} as const;
const PACKAGES = Object.values(TARGETS).map((id) => `@antelopejs/dms-${id}`);

/** A module that reports in a file what it runs with while it runs, and ships a frontend layer. */
const REPORTING_MODULE = `
const { rmSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { AddFrontendModule } = require("${INTERFACE}/page");
const { name, version } = require("./package.json");
const report = join(process.env.STORE_REPORTS, name.split("/")[1]);
let config;
exports.construct = (given) => {
  config = given;
  AddFrontendModule({ name, sourcePath: join(__dirname, "layer"), renderer: { name: "vue", version: "3" } });
};
exports.start = () => writeFileSync(report, JSON.stringify({ version, config }));
exports.stop = () => rmSync(report);
`;

const ManifestBody = z.object({
  modules: z.array(z.object({ name: z.string() })),
});

const UNWRITABLE = [
  {
    title: "a config built by a function",
    builtByFunction: true,
    reason: /antelope\.config\.ts.*not an object literal/,
  },
  {
    title: "a config file that is not writable",
    builtByFunction: false,
    reason: /antelope\.config\.ts.*(EACCES|EPERM)/,
  },
];

function declared(id: string, disabled?: boolean): ModuleDeclaration {
  return {
    source: {
      type: "package",
      package: `@antelopejs/dms-${id}`,
      version: RANGE,
    },
    config: { api: "${@api.API_LOCAL_BASE_URL}" },
    disabled,
  };
}

const DECLARED = {
  media: declared(TARGETS.enable, true),
  mailing: declared(TARGETS.disable),
  marketing: declared(TARGETS.update),
  saas: declared(TARGETS.uninstall),
};

for (const { title, builtByFunction, reason } of UNWRITABLE) {
  describe(`[integration] module store with ${title}`, function () {
    this.timeout(OPERATION_TIMEOUT_MS);

    let npm: RecordingNpm;
    let reports: string;
    let replica: ReplicaProcess;
    let owner: AxiosInstance;

    before(async function () {
      this.timeout(BOOT_TIMEOUT_MS);
      npm = await recordNpm();
      await publishReleases(npm, PACKAGES, REPORTING_MODULE, {
        [INTERFACE]: "*",
      });
      reports = await mkdtemp(path.join(tmpdir(), "dms-store-reports-"));
      replica = await ReplicaProcess.start(
        `store-config-write-${builtByFunction}`,
        NO_PROVISIONING_HOLD_MS,
        {
          modules: DECLARED,
          builtByFunction,
          env: { DMS_SETUP_TOKEN: SETUP_TOKEN, STORE_REPORTS: reports },
        },
      );
      await replica.started();
      if (!builtByFunction) await chmod(replica.configFile, READ_ONLY);

      owner = await signInStoreOwner(replica.baseUrl, SETUP_TOKEN);
    });

    after(async () => {
      await replica?.remove();
      await npm.restore();
      await rm(reports, { recursive: true, force: true });
    });

    async function platform() {
      const running = await Promise.all(
        (await readdir(reports)).map(
          async (name): Promise<[string, string]> => [
            name,
            await readFile(path.join(reports, name), "utf-8"),
          ],
        ),
      );
      const manifest = parseBody(
        ManifestBody,
        await owner.get("/dms/frontend", {
          headers: { "x-dms-bootstrap": REPLICA_SECRET },
        }),
      );
      return {
        running: Object.fromEntries(running),
        layers: manifest.modules
          .map(({ name }) => name)
          .filter((name) => PACKAGES.includes(name))
          .sort(),
      };
    }

    for (const [kind, id] of Object.entries(TARGETS)) {
      it(`leaves the platform as it was after a failed ${kind} and says why the file could not be written (fails when the rollback stops on the write's own error, or leaves what the ${kind} loaded or stopped)`, async () => {
        const before = await platform();

        const error = await runStoreOperation(owner, kind, id);

        expect(await platform()).to.deep.equal(before);
        expect(error).to.match(reason);
      });
    }
  });
}
