import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@antelopejs/interface-core/config";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import {
  HARNESS_MODULES,
  MONGO_BINARY_VERSION,
  UNREACHABLE_CLIENT_BASE_URL,
} from "./helpers/harness-modules";

const ANY_FREE_PORT = 0;
/** The library's 10 s is too short for a mongod that starts on a busy CI runner. */
const MONGO_LAUNCH_TIMEOUT_MS = 60_000;

const UNUSED_PUBLIC_BASE_URL = "https://api.test.example.com";
const API_LOCAL_BASE_URL = "${@api.API_LOCAL_BASE_URL}";
const JWT_SECRET = "test-jwt-secret-of-at-least-32-bytes";

const HTML_RENDER_SECRET = "test-html-render-secret";
const BOOTSTRAP_SECRET = "test-bootstrap-secret";

const UNREACHABLE_SMTP_HOST = "127.0.0.1";
const CLOSED_SMTP_PORT = 1;
const LOCAL_API_PATH = process.env.DMS_TEST_API_PATH;
const LOCAL_MONGODB_PATH = process.env.DMS_TEST_MONGODB_PATH;
const LOCAL_STORAGE_PATH = process.env.DMS_TEST_STORAGE_PATH;

/**
 * Makes the test replica set acknowledge a write once it is applied, not
 * once a majority has journaled it. With the implicit `majority` default each
 * write waits for a journal sync, which on Windows runners can take hundreds
 * of milliseconds and adds up to a stall past the 2000 ms test timeout.
 */
async function acknowledgeWritesOnApply(url: string): Promise<void> {
  const client = await MongoClient.connect(url);
  try {
    await client.db("admin").command({
      setDefaultRWConcern: 1,
      defaultWriteConcern: { w: 1 },
    });
  } finally {
    await client.close();
  }
}

/**
 * A backend URL off this machine, for which the DMS keeps its MCP bridge file
 * unwritten. `scripts/test-shards.mjs` asks for it in the shards whose specs do
 * not read that file, which every DMS of the package would write at once.
 */
const MCP_BACKEND = process.env.DMS_TEST_NO_BRIDGE
  ? { backendUrl: UNUSED_PUBLIC_BASE_URL }
  : {};

const LOCAL_INSTALL_COMMAND = process.env.DMS_PREBUILT ? [] : ["pnpm compile"];
const INSTALLED_API = {
  type: "local" as const,
  path: "node_modules/@antelopejs/api",
};
const INSTALLED_MONGODB = {
  type: "local" as const,
  path: "node_modules/@antelopejs/mongodb",
};
const INSTALLED_EVENT_STORE = {
  type: "local" as const,
  path: "node_modules/@antelopejs/event-store-database",
};

function providerSource(
  path: string | undefined,
  packageName: string,
  version: string,
) {
  if (path) {
    return {
      type: "local" as const,
      path,
      installCommand: ["pnpm build"],
    };
  }
  return { type: "package" as const, package: packageName, version };
}

let mongod: MongoMemoryReplSet;
let storageDir: string;

export default defineConfig({
  name: "dms-test",
  cacheFolder: ".antelope/cache",
  logging: {
    channelFilter: {
      "*": "warn",
    },
  },
  modules: {
    local: {
      source: {
        type: "local",
        path: ".",
        installCommand: LOCAL_INSTALL_COMMAND,
      },
      config: {
        clientBaseUrl: UNREACHABLE_CLIENT_BASE_URL,
        auth: {
          jwtSecret: JWT_SECRET,
        },
        htmlRender: {
          serviceSecret: HTML_RENDER_SECRET,
        },
        frontend: {
          bootstrapSecret: BOOTSTRAP_SECRET,
        },
        mcp: {
          enabled: true,
          mcpJson: false,
          codexConfig: false,
          ...MCP_BACKEND,
        },
        ai: { analyst: "data", actions: true },
        userErasure: { pollEveryMs: 250, firstRetryMs: 250, holdMs: 3000 },
      },
    },
    "attachment-host": {
      source: {
        type: "local",
        path: "test-hosts/attachment-host",
      },
    },
    "sales-host": {
      source: {
        type: "local",
        path: "test-hosts/sales-host",
      },
    },

    "reload-host": {
      source: {
        type: "local",
        path: "test-hosts/reload-host",
      },
    },
    "invite-extension-host": {
      source: {
        type: "local",
        path: "test-hosts/invite-extension-host",
      },
    },
    "api-endpoint": {
      source: {
        type: "local",
        path: "test-hosts/api-endpoint",
      },
      config: {
        apiBaseUrl: API_LOCAL_BASE_URL,
      },
    },
    mongodb: {
      source: LOCAL_MONGODB_PATH
        ? providerSource(
            LOCAL_MONGODB_PATH,
            "@antelopejs/mongodb",
            HARNESS_MODULES.mongodb,
          )
        : INSTALLED_MONGODB,
    },
    "event-store-database": { source: INSTALLED_EVENT_STORE },
    "auth-jwt": {
      source: {
        type: "package",
        package: "@antelopejs/auth-jwt",
        version: HARNESS_MODULES["auth-jwt"],
      },
      config: {
        secret: JWT_SECRET,
      },
    },
    api: {
      source: LOCAL_API_PATH
        ? providerSource(LOCAL_API_PATH, "@antelopejs/api", "^1.7.0")
        : INSTALLED_API,
      config: {
        publicBaseUrl: UNUSED_PUBLIC_BASE_URL,
        servers: [{ protocol: "http", host: "127.0.0.1", port: ANY_FREE_PORT }],
      },
    },
    "file-storage-local": {
      source: providerSource(
        LOCAL_STORAGE_PATH,
        "@antelopejs/file-storage-local",
        HARNESS_MODULES["file-storage-local"],
      ),
    },
    nodemailer: {
      source: {
        type: "package",
        package: "@antelopejs/nodemailer",
        version: HARNESS_MODULES.nodemailer,
      },
      config: {
        host: UNREACHABLE_SMTP_HOST,
        port: CLOSED_SMTP_PORT,
      },
    },
  },
  test: {
    folder: process.env.DMS_TEST_DIR ?? "dist/test",
    async setup() {
      mongod = await MongoMemoryReplSet.create({
        replSet: { count: 1 },
        binary: { version: MONGO_BINARY_VERSION },
        instanceOpts: [{ launchTimeout: MONGO_LAUNCH_TIMEOUT_MS }],
      });
      storageDir = await mkdtemp(
        join(process.env.RUNNER_TEMP ?? tmpdir(), "dms-test-storage-"),
      );

      const mongoUrl = mongod.getUri();
      await acknowledgeWritesOnApply(mongoUrl);
      process.env.TEST_MONGO_URL = mongoUrl;
      process.env.TEST_JWT_SECRET = JWT_SECRET;
      process.env.TEST_BOOTSTRAP_SECRET = BOOTSTRAP_SECRET;

      return {
        modules: {
          mongodb: {
            config: { url: mongoUrl, database: "dms-core" },
          },
          "file-storage-local": {
            config: {
              storagePath: storageDir,
              baseUrl: API_LOCAL_BASE_URL,
              defaultVisibility: "private",
            },
          },
        },
      };
    },
    async cleanup() {
      try {
        if (mongod) await mongod.stop();
      } finally {
        if (storageDir) await rm(storageDir, { recursive: true, force: true });
      }
    },
  },
});
