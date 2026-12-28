const root = "^packages/interface-dms/src/";
const tiers = [
  ["index.ts", "user-data-contract.ts"],
  ["invites.ts"],
  ["invite-options.ts"],
  ["invite-resolution.ts", "invite-extensions.ts"],
  [
    "data-controllers/",
    "invite-extensions/",
    "layout-banners.ts",
    "notifications/",
    "quick-actions.ts",
  ],
  ["tenant-ownership.ts"],
  ["tenant-members.ts"],
  ["tenant-lifecycle.ts", "tenant-provisioning.ts"],
  ["component-slots.ts", "period-request.ts"],
  ["base/"],
  ["page.ts"],
  ["page/"],
  [
    "guards.ts",
    "permission-gate.ts",
    "component-options/",
    "internal/component-slots.ts",
  ],
  ["component.ts"],
  ["component-filter.ts"],
  ["permissions.ts"],
  ["permissions-resolver.ts", "tenant-scoped-model.ts"],
  ["db/", "request-tenant.ts"],
  ["auth/"],
  ["hooks.ts"],
  ["hook-types.ts"],
  ["audit-trail.ts"],
  [
    "tenant-export.ts",
    "attachments.ts",
    "realtime.ts",
    "uploads.ts",
    "tenant-access.ts",
    "connection-access.ts",
    "utils/",
    "constants.ts",
    "types.ts",
    "html-render/",
    "client-ip.ts",
    "client-base-url.ts",
    "api-base-url.ts",
    "invitee-display-name.ts",
    "tones.ts",
    "component-anatomy.ts",
    "component-events.ts",
    "component-placement.ts",
    "watch-actions.ts",
    "export-status.ts",
    "invite-extension-payloads.ts",
  ],
  ["json.ts"],
  [
    "internal/registration-identity.ts",
    "internal/registration-owner.ts",
    "internal/table-view-recording.ts",
  ],
];
/** The files under `internal/` that stand behind each public unit. */
const internals = new Map(
  Object.entries({
    "attachments.ts": ["attachments"],
    "audit-trail.ts": ["audit-principal", "audit-trail-exclusion"],
    "component.ts": [
      "component-builder",
      "component-permissions",
      "component-serialization",
      "component-watch-filter",
      "component-watches",
      "own-entry",
    ],
    "guards.ts": ["permission-guards"],
    "tenant-lifecycle.ts": ["stopped-holders"],
    "invite-resolution.ts": [
      "invite-content",
      "invite-membership",
      "invite-replacement",
      "invite-resolution",
    ],
    "invites.ts": ["invite-handout", "invites"],
    "permission-gate.ts": ["permission-gate"],
    "permissions.ts": [
      "kept-access",
      "member-permissions",
      "permission-ids",
      "permission-requirements",
    ],
    "tenant-access.ts": ["tenant-access"],
    "tenant-members.ts": ["member-add-turn"],
    "tenant-ownership.ts": ["member-changes", "tenant-ownership"],
    "uploads.ts": ["uploads"],
    "user-data-contract.ts": ["stored-events"],
  }),
);
/** The public files that make one unit with the file naming them, since each side's types name the other's. */
const parts = new Map([["component.ts", ["component-parts.ts"]]]);
/**
 * @param {string} text
 * @returns {string}
 */
const escape = (text) => text.replaceAll(".", "\\.");
/**
 * @param {string} unit
 * @returns {string[]}
 */
const unitPaths = (unit) =>
  unit.endsWith("/")
    ? [`${root}${unit}`]
    : [
        ...[unit, ...(parts.get(unit) ?? [])].map(
          (file) => `${root}${escape(file)}$`,
        ),
        ...(internals.get(unit) ?? []).map(
          (file) => `${root}internal/${escape(file)}\\.ts$`,
        ),
      ];
/**
 * @param {string} unit
 * @returns {string}
 */
const slug = (unit) => unit.replace(/\/$/, "").replaceAll(".", "-");
const rankedPaths = tiers.flat().flatMap(unitPaths);

/** @type {import("../.dependency-cruiser.cjs").Area} */
module.exports = {
  forbidden: [
    {
      name: "interface-dms-unranked-target",
      severity: "error",
      from: { path: root },
      to: { path: root, pathNot: rankedPaths },
    },
    {
      name: "interface-dms-unranked-source",
      severity: "error",
      from: { path: root, pathNot: rankedPaths },
      to: { path: root },
    },
    {
      name: "interface-dms-no-dms-package",
      severity: "error",
      from: { path: root },
      to: { path: "^packages/dms/" },
    },
    ...tiers.flatMap((tier, rank) =>
      tier.flatMap((unit) => {
        const forbidden = tiers
          .slice(0, rank)
          .flat()
          .concat(tier.filter((peer) => peer !== unit))
          .flatMap(unitPaths);
        if (forbidden.length === 0) return [];
        return [
          {
            name: `interface-dms-${slug(unit)}-no-upward`,
            severity: "error",
            from: { path: unitPaths(unit) },
            to: { path: forbidden },
          },
        ];
      }),
    ),
  ],
};
