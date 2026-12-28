import { GetModel } from "@antelopejs/interface-database-decorators";
import { Card } from "@antelopejs/interface-dms/base";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { RoleModel } from "@antelopejs/interface-dms/db";
import {
  Category,
  type MenuOptions,
  PageController,
  pagesCategory,
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";

type AccessOptions = Pick<
  MenuOptions,
  "authOnly" | "noComponentPermissions" | "publicAccess"
>;

export const RECORD_PAGE_KINDS = [
  "permission",
  "authOnly",
  "noComponentPermissions",
  "publicAccess",
] as const;

export type RecordPageKind = (typeof RECORD_PAGE_KINDS)[number];

const ACCESS: Record<RecordPageKind, AccessOptions> = {
  permission: {},
  authOnly: { authOnly: true },
  noComponentPermissions: { noComponentPermissions: true },
  publicAccess: { publicAccess: true },
};

export const RECORD_PAGE_BLOCK = "notes";
export const RECORD_PAGE_BLOCK_TITLE = "Notes of the depot";

/** The header button that asks for the permission of the record page a role holds. */
export const RECORD_PAGE_GATED_BUTTON = "gated-export";

/** The id of the page that opens as `kind` says, and that reads a record or not. */
export const recordPageId = (kind: RecordPageKind, reads: boolean): string =>
  `${reads ? "record" : "plain"}-page-${kind.toLowerCase()}`;

/** The pages whose record was read, in order: a test empties it first. */
export const recordReads: string[] = [];

/** The role `:id` names, as the record: a table each workspace has its own of. */
const recordLayout = (page: string) =>
  DefaultLayout({
    record: async ({ params, query, tenantId }) => {
      recordReads.push(page);
      return GetModel(RoleModel, tenantId).get(params?.id ?? query?.id ?? "");
    },
    headerActions: [
      {
        id: "map",
        label: "Map",
        target: {
          type: "external",
          url: "https://maps.example.com/?q={{record.name}}",
        },
      },
      {
        id: RECORD_PAGE_GATED_BUTTON,
        label: "Export",
        permissionId: recordPageId("permission", true),
        target: { type: "external", url: "https://example.com/export" },
      },
    ],
  });

function registerRecordPage(
  id: string,
  access: AccessOptions,
  layout = DefaultLayout(),
): void {
  RegisterPage()(
    class extends RootPageController(
      id,
      { displayName: id, hidden: true, urlSlug: `${id}/:id`, ...access },
      layout,
    ) {
      static [RECORD_PAGE_BLOCK] = Card({ title: RECORD_PAGE_BLOCK_TITLE });
    },
  );
}

for (const kind of RECORD_PAGE_KINDS) {
  const reading = recordPageId(kind, true);
  registerRecordPage(reading, ACCESS[kind], recordLayout(reading));
  registerRecordPage(recordPageId(kind, false), ACCESS[kind]);
}

const openCategory = Category("record-open", {
  displayName: "Open",
  category: pagesCategory,
  hidden: true,
  publicAccess: true,
});

/** The access each page declares under a category that is open to visitors. */
export const PAGES_UNDER_PUBLIC_CATEGORY = {
  "open-inherits": {},
  "open-authonly": { authOnly: true },
  "open-members": { memberAccess: true },
  "open-closed": { publicAccess: false },
} satisfies Record<
  string,
  Pick<MenuOptions, "authOnly" | "memberAccess" | "publicAccess">
>;

for (const [id, access] of Object.entries(PAGES_UNDER_PUBLIC_CATEGORY)) {
  RegisterPage()(
    class extends PageController(id, {
      displayName: id,
      category: openCategory,
      ...access,
    }) {},
  );
}
