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
import type { TenantTokenInput } from "@antelopejs/interface-dms/auth";
import { expect } from "chai";
import {
  assertPermissionGuardsResolve,
  internal as guardsImpl,
} from "../../../../implementations/dms/guards";
import { internal as dmsAuthImpl } from "../../../../implementations/dms-auth";
import { internal as pageImplInternal } from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import { httpRejectionOf } from "../../../helpers/http-rejection";

const HTTP_FORBIDDEN = 403;
const MEMBER_TOKEN: TenantTokenInput = {
  id: "guard-request-member",
  rawToken: "guard-request-token",
  tenantId: "",
};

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

/** The refusal key a request on `target` answers with; fails when it admits the member. */
async function refusalOf(
  target: Parameters<typeof guardsImpl.AuthUserWithPermissionValidator>[0],
): Promise<string> {
  const error = await httpRejectionOf(
    guardsImpl.AuthUserWithPermissionValidator(target, MEMBER_TOKEN),
  );
  expect(error.getStatus()).to.equal(HTTP_FORBIDDEN);
  return String(error.getBody());
}

describe("[unit] interfaces/dms/guards — a request refuses a permission guard whose target resolves to no permission", () => {
  const signedIn = dmsAuthImpl.AuthUserValidator;

  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
    Object.defineProperty(dmsAuthImpl, "AuthUserValidator", {
      configurable: true,
      value: async () => ({ _id: MEMBER_TOKEN.id }),
    });
  });

  after(() => {
    Object.defineProperty(dmsAuthImpl, "AuthUserValidator", {
      configurable: true,
      value: signedIn,
    });
  });

  it("refuses a signed-in member on a component no page holds (fails when the guard admits them)", async () => {
    const panel = CustomComponent("GuardRequestPanel").meta({ name: "Panel" });

    expect(await refusalOf(panel)).to.contain(
      "$dms.refusals.permissions.guard_resolves_to_no_permission",
    );
  });

  it("refuses a signed-in member on a page whose module unloaded it (fails when the guard admits them)", async () => {
    class ArchivePage extends PageController("guard-request-unloaded", {
      displayName: "Archive",
      description: "Pages a reload took away.",
      category: pagesCategory,
    }) {}
    const page = GetMetadata(ArchivePage, PageMetadata);
    await page.Register();
    page.Dispose();

    expect(await refusalOf(ArchivePage)).to.contain(
      "$dms.refusals.permissions.guard_resolves_to_no_permission",
    );
  });
});
