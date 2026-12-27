import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AntelopeModuleConfig } from "@antelopejs/interface-core/config";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { MongoClient } from "mongodb";
import { z } from "zod";
import { recordNpm, type RecordingNpm } from "../helpers/recording-npm";
import { ReplicaProcess } from "../helpers/replica-process";
import {
  INSTALLED,
  LATEST,
  publishReleases,
  RANGE,
  runStoreOperation,
  signInStoreOwner,
} from "../helpers/store-platform";

const BOOT_TIMEOUT_MS = 240_000;
const OPERATION_TIMEOUT_MS = 60_000;
const NO_PROVISIONING_HOLD_MS = 0;
const SETUP_TOKEN = "store-declared-entry-setup-token-0123456789";
const PLATFORM_DATABASE = "store-declared-entry";
const PINNED_DATABASE = "store-declared-entry-reports";
const DATABASE_INTERFACE = "@antelopejs/interface-database";
const HIDDEN_EXPORT = "@antelopejs/interface-email";
const INSTALLED_MONGODB = path.resolve(
  __dirname,
  "../../../node_modules/@antelopejs/mongodb",
);

/** One module to enable, which no start loaded, and one to update, which the start did. */
const ENABLED = "media";
const UPDATED = "marketing";
const PACKAGES = [ENABLED, UPDATED].map((id) => `@antelopejs/dms-${id}`);

/**
 * A module that writes one row to the database it is bound to, then reports in
 * a file what the runtime holds for it.
 */
const PINNED_MODULE = `
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { GetModuleInfo } = require("@antelopejs/interface-core/modules");
const { Schema } = require("${DATABASE_INTERFACE}");
const { name, version } = require("./package.json");
const id = name.split("-").pop();
let config;
exports.construct = (given) => {
  config = given;
};
exports.start = async () => {
  const data = new Schema("store-entry-" + id, { runs: { fields: { version: "string" }, indexes: {} } });
  await data.instance().table("runs").insert({ version }).run();
  const { importOverrides, disabledExports } = await GetModuleInfo(id);
  writeFileSync(join(process.env.STORE_REPORTS, id + "@" + version), JSON.stringify({ config, importOverrides, disabledExports }));
};
`;

/**
 * Where MongoDB's own dependencies are: the core runs a second one from a copy
 * of the package, which has none.
 */
async function dependenciesOfMongodb(): Promise<string> {
  return path.resolve(await realpath(INSTALLED_MONGODB), "../..");
}

const Report = z.object({
  config: z.object({ label: z.string() }),
  importOverrides: z.record(z.string(), z.array(z.string())),
  disabledExports: z.array(z.string()),
});

const FILE_LABEL = "from-the-file";
const ENVIRONMENT_LABEL = "from-the-environment";

/** What a start gives a module from its entry, the database it writes to included. */
const AS_DECLARED = {
  config: { label: FILE_LABEL },
  importOverrides: { [DATABASE_INTERFACE]: ["reports-db"] },
  disabledExports: [HIDDEN_EXPORT],
  databases: [PINNED_DATABASE],
};

/** The updated module's entry also takes a setting from `envOverrides`, which a start refuses on a disabled one. */
const OVERRIDDEN = {
  ...AS_DECLARED,
  config: { label: ENVIRONMENT_LABEL },
};

function declared(id: string, disabled?: boolean): AntelopeModuleConfig {
  return {
    source: {
      type: "package" as const,
      package: `@antelopejs/dms-${id}`,
      version: RANGE,
    },
    config: { label: FILE_LABEL },
    importOverrides: { [DATABASE_INTERFACE]: "reports-db" },
    disabledExports: [HIDDEN_EXPORT],
    disabled,
  };
}

describe("[integration] module store on an entry with import overrides", function () {
  this.timeout(OPERATION_TIMEOUT_MS);

  let npm: RecordingNpm;
  let reports: string;
  let replica: ReplicaProcess;
  let owner: AxiosInstance;

  before(async function () {
    this.timeout(BOOT_TIMEOUT_MS);
    npm = await recordNpm();
    await publishReleases(npm, PACKAGES, PINNED_MODULE, {
      [DATABASE_INTERFACE]: "*",
      "@antelopejs/interface-core": "*",
    });
    reports = await mkdtemp(path.join(tmpdir(), "dms-store-reports-"));
    replica = await ReplicaProcess.start(
      PLATFORM_DATABASE,
      NO_PROVISIONING_HOLD_MS,
      {
        modules: {
          "reports-db": {
            source: { type: "local", path: INSTALLED_MONGODB },
            config: {
              url: process.env.TEST_MONGO_URL,
              database: PINNED_DATABASE,
            },
          },
          [ENABLED]: declared(ENABLED, true),
          [UPDATED]: declared(UPDATED),
        },
        envOverrides: {
          STORE_LABEL: [`modules.${UPDATED}.config.label`],
        },
        env: {
          DMS_SETUP_TOKEN: SETUP_TOKEN,
          STORE_REPORTS: reports,
          STORE_LABEL: ENVIRONMENT_LABEL,
          NODE_PATH: await dependenciesOfMongodb(),
        },
      },
    );
    await replica.started();
    owner = await signInStoreOwner(replica.baseUrl, SETUP_TOKEN);
  });

  after(async () => {
    await replica?.remove();
    await npm.restore();
    await rm(reports, { recursive: true, force: true });
  });

  async function running(id: string, version: string) {
    const report = Report.parse(
      JSON.parse(
        await readFile(path.join(reports, `${id}@${version}`), "utf-8"),
      ),
    );
    const client = await MongoClient.connect(process.env.TEST_MONGO_URL ?? "");
    try {
      const databases: string[] = [];
      for (const database of [PLATFORM_DATABASE, PINNED_DATABASE]) {
        const rows = await client
          .db(database)
          .collection(`store-entry-${id}__runs`)
          .countDocuments({ version });
        if (rows > 0) databases.push(database);
      }
      return { ...report, databases };
    } finally {
      await client.close();
    }
  }

  it("enables a module with the entry a start would give it (fails when the store loads only its source and config)", async () => {
    expect(await running(UPDATED, INSTALLED)).to.deep.equal(OVERRIDDEN);

    expect(await runStoreOperation(owner, "enable", ENABLED)).to.equal(
      undefined,
    );

    expect(await running(ENABLED, INSTALLED)).to.deep.equal(AS_DECLARED);
  });

  it("updates a module with the entry a start would give it (fails when the new release loses the pin)", async () => {
    expect(await runStoreOperation(owner, "update", UPDATED)).to.equal(
      undefined,
    );

    expect(await running(UPDATED, LATEST)).to.deep.equal(OVERRIDDEN);
    const file = await readFile(replica.configFile, "utf-8");
    expect(file.match(/"importOverrides"|importOverrides:/g)).to.have.length(2);
    expect(file.match(/"disabledExports"|disabledExports:/g)).to.have.length(2);
  });
});
