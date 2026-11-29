import { defineConfig } from "@antelopejs/interface-core/config";

const preferredApiPort = process.env.PORT ?? "5010";
const dmsClientUrl = process.env.DMS_CLIENT_BASE_URL;
const dmsModuleRoot = process.env.DMS_MODULE_ROOT ?? "..";
const dmsInstallCommand = process.env.DMS_PREBUILT
  ? []
  : ["pnpm build", "pnpm --dir playground build"];

export default defineConfig({
  name: "test",
  logging: {
    channelFilter: {
      "*": "trace",
    },
  },
  modules: {
    dms: {
      source: {
        type: "local",
        path: dmsModuleRoot,
        watchDir: ["src"],
        installCommand: dmsInstallCommand,
      },
      config: {
        homepage: "/examples/overview",
        meta: {
          title: "AntelopeJS",
          description: "AntelopeJS DMS playground",
        },
        auth: {
          jwtSecret: process.env.DMS_JWT_SECRET ?? "dev",
        },
        htmlRender: {
          serviceSecret: process.env.DMS_HTML_RENDER_SECRET ?? "dev",
        },
        apiBaseUrl: "${@api.API_PUBLIC_BASE_URL}",
        clientBaseUrl: dmsClientUrl,
        mcp: { backendUrl: "${@api.API_LOCAL_BASE_URL}" },
        frontend: {
          bootstrapSecret: process.env.DMS_BOOTSTRAP_SECRET,
        },
        docsPreview: true,
      },
    },
    playground: {
      source: {
        type: "local",
        path: ".",
        watchDir: ["src"],
        reloadCommand: ["pnpm exec tsc"],
      },
    },
    mongodb: {
      source: {
        type: "package",
        package: "@antelopejs/mongodb",
        version: "~1.8.13",
      },
      config: {
        url: process.env.MONGO_URL ?? "mongodb://localhost:27017",
        database: process.env.MONGO_DATABASE ?? "playground_dms",
      },
      importOverrides: [],
      disabledExports: [],
    },
    "dms-database": {
      source: {
        type: "package",
        package: "@antelopejs/dms-database",
        version: "0.7.1-next.239.g0092208",
      },
    },
    "auth-jwt": {
      source: {
        type: "package",
        package: "@antelopejs/auth-jwt",
        version: "^1.1.3",
      },
      config: {
        secret: process.env.AUTH_JWT_SECRET ?? "dev",
      },
    },
    api: {
      source: {
        type: "package",
        package: "@antelopejs/api",
        version: "~1.7.9",
      },
      config: {
        servers: [{ protocol: "http", port: preferredApiPort }],
        publicBaseUrl: dmsClientUrl,
        cors: {
          allowedOrigins: [
            dmsClientUrl ?? "http://localhost:3001",
            /^https:\/\/[a-z0-9-]+\.onamp\.dev$/,
          ],
        },
      },
    },
    "file-storage-local": {
      source: {
        type: "package",
        package: "@antelopejs/file-storage-local",
        version: ">=0.2.2 <1.0.0",
      },
      config: {
        storagePath: ".antelope/file-storage",
        baseUrl: "${@api.API_PUBLIC_BASE_URL}",
        defaultVisibility: "private",
        stagingExpiration: 86400,
      },
    },
    nodemailer: {
      source: {
        type: "package",
        package: "@antelopejs/nodemailer",
        version: ">=0.0.13 <1.0.0",
      },
      config: {
        ethereal: true,
      },
    },
  },
  environments: {
    docs: {
      logging: { channelFilter: { "*": "warn" } },
      modules: {
        dms: {
          config: {
            mcp: { enabled: true, backendUrl: "${@api.API_LOCAL_BASE_URL}" },
            builder: { enabled: true },
          },
        },
        nodemailer: {
          config: {
            ethereal: false,
            host: "127.0.0.1",
            port: Number(process.env.DMS_SMTP_PORT ?? "9"),
          },
        },
      },
    },
  },
});
