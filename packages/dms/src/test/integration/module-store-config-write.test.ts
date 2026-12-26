import { chmod, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import type { ModuleDeclaration } from "@antelopejs/interface-core/modules";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import axios, { type AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { parseAuthBody } from "../helpers/auth";
import { parseBody } from "../helpers/parse-body";
import { recordNpm, type RecordingNpm } from "../helpers/recording-npm";
import { REPLICA_SECRET, ReplicaProcess } from "../helpers/replica-process";

const BOOT_TIMEOUT_MS = 240_000;
const OPERATION_TIMEOUT_MS = 60_000;
const POLL_MS = 100;
const NO_PROVISIONING_HOLD_MS = 0;
const HTTP_OK = 200;
const READ_ONLY = 0o444;
const SETUP_TOKEN = "store-config-write-setup-token-0123456789";
const OWNER = { email: "owner@store.test", password: "StorePassw0rd!" };
const LISTING = "/dms/store/listing";
const INTERFACE = "@antelopejs/interface-dms";
const INSTALLED = "1.0.0";
const LATEST = "1.1.0";
const RANGE = "^1.0.0";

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

const ListingBody = z.object({
  busy: z.boolean(),
  modules: z.array(z.object({ id: z.string(), error: z.string().optional() })),
});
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

async function publishReleases(npm: RecordingNpm): Promise<void> {
  const dependencies = { [INTERFACE]: "*" };
  for (const name of PACKAGES) {
    for (const version of [INSTALLED, LATEST]) {
      await npm.publish(
        {
          name,
          version,
          main: "index.js",
          packageManager: "npm@10.0.0",
          dependencies,
        },
        { "index.js": REPORTING_MODULE },
      );
    }
  }
  await npm.answer(
    Object.fromEntries(
      PACKAGES.flatMap((name): [string, JsonValue][] => [
        [`${name}@latest`, { version: LATEST, dependencies }],
        [`${name}@${RANGE}`, INSTALLED],
        [`${name}@^${LATEST}`, LATEST],
      ]),
    ),
    0,
  );
}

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
      await publishReleases(npm);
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

      owner = axios.create({
        baseURL: replica.baseUrl,
        validateStatus: () => true,
        headers: { "x-antelopejs-namespace": "default" },
      });
      const registered = await owner.post("/api/onboarding/register", {
        ...OWNER,
        firstName: "Store",
        lastName: "Owner",
        setupToken: SETUP_TOKEN,
      });
      expect(registered.status, JSON.stringify(registered.data)).to.equal(
        HTTP_OK,
      );
      const session = parseAuthBody(await owner.post("/api/auth/login", OWNER));
      owner.defaults.headers.common.Authorization = `Bearer ${session.access_token}`;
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

    async function settledError(id: string): Promise<string | undefined> {
      for (;;) {
        const listing = parseBody(ListingBody, await owner.get(LISTING));
        if (!listing.busy) {
          return listing.modules.find((module) => module.id === id)?.error;
        }
        await setTimeout(POLL_MS);
      }
    }

    for (const [kind, id] of Object.entries(TARGETS)) {
      it(`leaves the platform as it was after a failed ${kind} and says why the file could not be written (fails when the rollback stops on the write's own error, or leaves what the ${kind} loaded or stopped)`, async () => {
        const before = await platform();

        const accepted = await owner.post(`/dms/store/${kind}`, { id });
        expect(accepted.status, JSON.stringify(accepted.data)).to.equal(
          HTTP_OK,
        );

        const error = await settledError(id);

        expect(await platform()).to.deep.equal(before);
        expect(error).to.match(reason);
      });
    }
  });
}
