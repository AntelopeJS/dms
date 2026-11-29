import { expect } from "chai";
import type { Permission } from "@antelopejs/interface-dms/permissions";
import type { RoleDeclaration } from "@antelopejs/interface-dms/roles";
import {
  matchesPermissionPattern,
  onlyReads,
  type PermissionCatalogue,
  pickedPermissions,
} from "../../../declared-roles/grants";
import {
  decideDeclaredRole,
  fingerprintOf,
} from "../../../declared-roles/provision";

const PERMISSIONS: Permission[] = [
  { id: "pages", title: "Pages", access: "read" },
  { id: "pages.stock", title: "Stock", access: "read" },
  { id: "pages.stock.table", title: "Table", access: "read" },
  { id: "pages.stock.table.list", title: "List", access: "read" },
  {
    id: "pages.stock.table.select",
    title: "Select",
    access: "read",
    defaultGranted: true,
  },
  { id: "pages.stock.table.view", title: "View", access: "read" },
  { id: "pages.stock.table.view.form", title: "View form", access: "read" },
  { id: "pages.stock.table.export", title: "Export", access: "read" },
  { id: "pages.stock.table.edit", title: "Edit", access: "write" },
  { id: "pages.stock.table.add", title: "Add", access: "write" },
  { id: "pages.stock.table.add.form", title: "Add form", access: "read" },
  { id: "pages.stock.table.recount", title: "Recount" },
  { id: "pages.stock-history", title: "History", access: "read" },
  { id: "settings", title: "Settings", access: "read" },
];

const CATALOGUE: PermissionCatalogue = new Map(
  PERMISSIONS.map((permission) => [permission.id, permission]),
);

function role(grants: RoleDeclaration["grants"]): RoleDeclaration {
  return { key: "test", name: "Test", grants };
}

describe("[unit] declared-roles/grants — matchesPermissionPattern", () => {
  it("matches a last `**` on the id before it and any depth below, not on a sibling sharing its prefix", () => {
    expect(matchesPermissionPattern("pages.stock.**", "pages.stock")).to.equal(
      true,
    );
    expect(
      matchesPermissionPattern("pages.stock.**", "pages.stock.table.list"),
    ).to.equal(true);
    expect(
      matchesPermissionPattern("pages.stock.**", "pages.stock-history"),
    ).to.equal(false);
  });

  it("keeps `*` within one segment", () => {
    expect(matchesPermissionPattern("pages.*", "pages.stock")).to.equal(true);
    expect(matchesPermissionPattern("pages.*", "pages.stock.table")).to.equal(
      false,
    );
    expect(
      matchesPermissionPattern("pages.stock*", "pages.stock-history"),
    ).to.equal(true);
  });

  it("reads the dots of an exact id literally", () => {
    expect(matchesPermissionPattern("pages.stock", "pagesXstock")).to.equal(
      false,
    );
  });

  it("matches every id on `**` alone", () => {
    expect(matchesPermissionPattern("**", "settings")).to.equal(true);
  });

  it("lets a leading or inner `**` stand for any depth, none included", () => {
    expect(
      matchesPermissionPattern("**.export", "pages.stock.table.export"),
    ).to.equal(true);
    expect(matchesPermissionPattern("**.export", "export")).to.equal(true);
    expect(
      matchesPermissionPattern("pages.**.list", "pages.stock.table.list"),
    ).to.equal(true);
    expect(matchesPermissionPattern("pages.**.list", "pages.list")).to.equal(
      true,
    );
    expect(
      matchesPermissionPattern("pages.**.list", "pages.stock.listing"),
    ).to.equal(false);
  });
});

describe("[unit] declared-roles/grants — onlyReads", () => {
  it("refuses a read declared under a write", () => {
    expect(onlyReads("pages.stock.table.view.form", CATALOGUE)).to.equal(true);
    expect(onlyReads("pages.stock.table.add.form", CATALOGUE)).to.equal(false);
  });

  it("refuses a permission whose access is unknown", () => {
    expect(onlyReads("pages.stock.table.recount", CATALOGUE)).to.equal(false);
  });
});

describe("[unit] declared-roles/grants — pickedPermissions", () => {
  it("picks only the reads of a read grant, and leaves out what every caller holds", () => {
    expect(
      pickedPermissions(
        role([{ pattern: "pages.stock.**", access: "read" }]),
        CATALOGUE,
      ),
    ).to.have.members([
      "pages.stock",
      "pages.stock.table",
      "pages.stock.table.list",
      "pages.stock.table.view",
      "pages.stock.table.view.form",
      "pages.stock.table.export",
    ]);
  });

  it("picks every match of a write grant, the unknown ones too", () => {
    expect(
      pickedPermissions(
        role([{ pattern: "pages.stock.table.**", access: "write" }]),
        CATALOGUE,
      ),
    ).to.include.members([
      "pages.stock.table.edit",
      "pages.stock.table.add.form",
      "pages.stock.table.recount",
    ]);
  });

  it("leaves out what `except` names", () => {
    expect(
      pickedPermissions(
        role([
          {
            pattern: "pages.stock.**",
            access: "read",
            except: ["**.export"],
          },
        ]),
        CATALOGUE,
      ),
    ).to.not.include("pages.stock.table.export");
  });
});

describe("[unit] declared-roles/provision — decideDeclaredRole", () => {
  const content = { name: "Readers", permissions: ["a", "b"] };
  const written = fingerprintOf(content);

  it("creates a role never written, unless a role of its name exists", () => {
    const state = { recorded: undefined, row: undefined, wanted: written };
    expect(decideDeclaredRole({ ...state, nameTaken: false })).to.equal(
      "created",
    );
    expect(decideDeclaredRole({ ...state, nameTaken: true })).to.equal("taken");
  });

  it("does not make again a role an administrator deleted", () => {
    expect(
      decideDeclaredRole({
        recorded: written,
        row: undefined,
        nameTaken: false,
        wanted: written,
      }),
    ).to.equal("deleted");
  });

  it("updates a role still as written and keeps one already as declared", () => {
    const state = { recorded: written, row: content, nameTaken: false };
    expect(decideDeclaredRole({ ...state, wanted: "other" })).to.equal(
      "updated",
    );
    expect(decideDeclaredRole({ ...state, wanted: written })).to.equal("kept");
  });

  it("leaves a role an administrator changed, even when the declaration changed too", () => {
    expect(
      decideDeclaredRole({
        recorded: written,
        row: { ...content, permissions: ["a"] },
        nameTaken: false,
        wanted: "other",
      }),
    ).to.equal("edited");
  });

  it("reads the permissions as a set, so a reordered save is no edit", () => {
    expect(
      fingerprintOf({ name: "Readers", permissions: ["b", "a", "a"] }),
    ).to.equal(written);
  });
});
