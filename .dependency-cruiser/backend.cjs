const root = "^packages/dms/src/";
const tiers = [
  ["mcp"],
  ["routes", "dev", "page-extensions", "mockup"],
  ["pages"],
  ["implementations"],
  ["store", "attachments", "realtime", "automation", "crons", "hooks"],
  ["db"],
  ["validation", "utils"],
  ["config"],
  ["types"],
];
const loaderEntries = [
  "dms/page",
  "dms/permissions",
  "dms/quick-actions",
  "dms/layout-banners",
  "dms/invite-extensions",
  "dms/permissions-resolver",
  "dms/tenant-access",
  "dms/connection-access",
  "dms/saas-mode",
  "dms/attachments",
  "dms/realtime",
  "dms/uploads",
  "dms/guards",
  "dms-base/table-view",
  "dms-base/distinct-values",
  "dms-base/phone-number",
  "dms-base/export-jobs",
  "dms-base/tenant-export-archive",
  "dms-base/composition",
  "dms/client-base-url",
  "dms/api-base-url",
  "dms/client-ip",
  "dms/audit-trail",
  "dms/audit-observer",
  "dms/ai",
];
const faces = new Map(
  Object.entries({
    routes: ["oauth", "oauth-config", "authentication"],
    mcp: [
      "access",
      "analysis-summary",
      "bridge",
      "confirmation-gate",
      "json",
      "log-buffer",
      "project-files",
      "protocol",
      "redact",
      "route",
      "tool",
    ],
    mockup: ["sketch"],
    pages: ["account", "members", "permissions", "preview"],
    implementations: [
      "dms/services",
      "dms-base/services",
      "dms-auth/services",
      "dms-auth/email-templates",
      "dms-builder/engine/catalog-connection",
      "dms-builder/engine/cell-displays",
      "dms-builder/engine/column-display",
      "dms-builder/engine/code-usages",
      "dms-builder/engine/design-export",
      "dms-builder/engine/design-fingerprint",
      "dms-builder/engine/design-input",
      "dms-builder/engine/design-preview",
      "dms-builder/engine/design-system-files",
      "dms-builder/engine/design-systems",
      "dms-builder/engine/project",
      "dms-html-render/services",
      "dms-notifications/services",
    ],
    store: ["frontend", "catalog"],
    utils: [
      "notification-tones",
      "email-subjects",
      "own-value",
      "image-signatures",
      "load-project-config",
      "client-ip/index",
      "notification-registry/index",
      "request-email-verification/index",
      "run-in-batches/index",
    ],
    realtime: ["table-view/index"],
    automation: ["automation-interface"],
    config: ["startup-config", "client-origin-cors", "session-handoff"],
  }),
);

/** @type {import("../.dependency-cruiser.cjs").Area} */
module.exports = {
  forbidden: [
    {
      name: "backend-unranked-folder",
      severity: "error",
      from: { path: root },
      to: {
        path: `${root}(?!(?:${[...tiers.flat(), "test"].join("|")})/)[^/]+/`,
      },
    },
    {
      name: "backend-no-composition-root",
      severity: "error",
      from: { path: `${root}(?:${tiers.flat().join("|")})/` },
      to: { path: `${root}[^/]+\\.[cm]?[jt]sx?$` },
    },
    {
      name: "backend-no-frontend",
      severity: "error",
      from: { path: root },
      to: { path: "^packages/dms/frontend-vue/" },
    },
    {
      name: "backend-interface-package-only",
      severity: "error",
      from: { path: root },
      to: { path: "^packages/interface-dms/src/" },
    },
    ...tiers.flatMap((tier, rank) =>
      tier.flatMap((name) => {
        const forbidden = tiers
          .slice(0, rank)
          .flat()
          .concat(tier.filter((peer) => peer !== name));
        if (forbidden.length === 0) return [];
        return [
          {
            name: `backend-${name}-no-upward`,
            severity: "error",
            from: { path: `${root}${name}/` },
            to: { path: `${root}(?:${forbidden.join("|")})/` },
          },
        ];
      }),
    ),
    ...tiers.flat().map((name) => ({
      name: `backend-${name}-entry-only`,
      severity: "error",
      from: { pathNot: `${root}${name}/` },
      to: {
        path: `${root}${name}/`,
        pathNot: [
          `${root}${name}/(?:index\\.ts|.+/index\\.ts)$`,
          ...(faces.get(name) ?? []).map(
            (face) => `${root}${name}/${face}\\.ts$`,
          ),
          ...(name === "implementations"
            ? loaderEntries.map(
                (entry) => `${root}implementations/${entry}\\.ts$`,
              )
            : []),
        ],
      },
    })),
  ],
};
