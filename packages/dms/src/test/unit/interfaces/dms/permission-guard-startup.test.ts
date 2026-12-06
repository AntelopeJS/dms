import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  PageController,
  PageMetadata,
  internal as pageInterfaceInternal,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import { expect } from "chai";
import { assertPermissionGuardsResolve } from "../../../../implementations/dms/guards";
import { internal as pageImplInternal } from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";

/** The message the start refuses with, or `""` when it starts. */
function refusal(): string {
  try {
    assertPermissionGuardsResolve();
  } catch (error) {
    if (error instanceof Error) return error.message;
    throw error;
  }
  return "";
}

describe("[unit] interfaces/dms/guards — the start refuses a permission guard that resolves to no permission", () => {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
  });

  it("names a guard whose page is undefined when the decorator runs, as an import cycle leaves it", () => {
    const pagesNotYetDefined: ControllerClass[] = [];
    class InvoicesAPI {}
    AuthUserWithPermission(pagesNotYetDefined[0])(
      InvoicesAPI.prototype,
      "user",
    );

    expect(refusal()).to.contain("InvoicesAPI.user");
  });

  it("names a guard on a page nobody registered", () => {
    class ReportsPage extends PageController("guard-startup-unregistered", {
      displayName: "Reports",
      category: pagesCategory,
    }) {}
    class ReportsAPI {}
    AuthUserWithPermission(ReportsPage)(ReportsAPI.prototype, "user");

    expect(refusal()).to.contain("ReportsAPI.user");
  });

  it("leaves a guard on a component no page holds yet to its requests, as a page extension grafts its own later", () => {
    const panel = CustomComponent("GuardStartupPanel").meta({ name: "Panel" });
    class PanelAPI {}
    AuthUserWithPermission(panel)(PanelAPI.prototype, "user");

    expect(refusal()).to.not.contain("PanelAPI.user");
  });

  it("passes a guard on a registered page", async () => {
    class ProfilePage extends PageController("guard-startup-registered", {
      displayName: "Profile",
      description: "The signed-in member's profile.",
      category: pagesCategory,
    }) {}
    const page = GetMetadata(ProfilePage, PageMetadata);
    await page.Register();
    try {
      class ProfileAPI {}
      AuthUserWithPermission(ProfilePage)(ProfileAPI.prototype, "user");

      expect(refusal()).to.not.contain("ProfileAPI.user");
    } finally {
      page.Dispose();
    }
  });
});
