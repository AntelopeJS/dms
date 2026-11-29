import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import { internal as pageImplInternal } from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { registerTableViewActions } from "@antelopejs/interface-dms/base/table-view/internal/factory-helpers";
import { ComponentBuilder } from "@antelopejs/interface-dms/component";
import {
  internal as pageInterfaceInternal,
  PageController,
  PageMetadata,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import { permissionMap } from "@antelopejs/interface-dms/page/internal/registry";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import {
  registerTestCategory,
  registerTestPage,
} from "../../../helpers/page-access";

const CATEGORY = "pages.pac-reports";
const PAGE = `${CATEGORY}.pac-overview`;
const PANEL = `${PAGE}.panel`;

function tableViewAccess(): Record<string, string | undefined> {
  const builder = new ComponentBuilder("pac-table");
  registerTableViewActions(builder, {
    hasNewForm: true,
    hasEditForm: true,
    hasViewForm: true,
    hasDeleteEndpoint: true,
    archiveMode: true,
    isExportEnabled: true,
    formsArePages: false,
  });
  permissionMap.set(builder, "pac.table");
  const access = Object.fromEntries(
    Object.values(builder.actions).map((action) => [
      action.id,
      action.toPermission()?.access,
    ]),
  );
  permissionMap.delete(builder);
  return access;
}

describe("[unit] interfaces/dms/permissions — what a permission reads or writes", () => {
  const cleanups: (() => void)[] = [];

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
    const reports = registerTestCategory("pac-reports", {
      displayName: "Reports",
      category: pagesCategory,
    });
    cleanups.push(reports.cleanup);
    class OverviewPage extends PageController("pac-overview", {
      displayName: "Overview",
      category: reports.category,
    }) {
      static panel = CustomComponent("PacPanel")
        .meta({ name: "Panel" })
        .action("regenerate", { title: "Regenerate", access: "write" })
        .action("preview", { title: "Preview", access: "read" })
        .action("legacy", { title: "Legacy" });
    }
    GetMetadata(OverviewPage, PageMetadata).SetComponent(
      "panel",
      OverviewPage.panel,
    );
    cleanups.push(await registerTestPage(OverviewPage));
  });

  after(() => {
    for (const cleanup of cleanups.reverse()) cleanup();
  });

  it("declares each table view action as a read or a write", () => {
    expect(tableViewAccess()).to.deep.equal({
      list: "read",
      select: "read",
      add: "write",
      edit: "write",
      view: "read",
      delete: "write",
      archive: "write",
      restore: "write",
      viewArchived: "read",
      export: "read",
    });
  });

  it("registers a category, a page and a component as reads", () => {
    expect(permissionsImpl.GetPermission(CATEGORY)?.access).to.equal("read");
    expect(permissionsImpl.GetPermission(PAGE)?.access).to.equal("read");
    expect(permissionsImpl.GetPermission(PANEL)?.access).to.equal("read");
  });

  it("carries what a custom action declares to its permission", () => {
    expect(
      permissionsImpl.GetPermission(`${PANEL}.regenerate`)?.access,
    ).to.equal("write");
    expect(permissionsImpl.GetPermission(`${PANEL}.preview`)?.access).to.equal(
      "read",
    );
  });

  it("leaves the access of an action that declares none unknown", () => {
    const legacy = permissionsImpl.GetPermission(`${PANEL}.legacy`);
    expect(legacy?.id).to.equal(`${PANEL}.legacy`);
    expect(legacy?.access).to.equal(undefined);
  });
});
