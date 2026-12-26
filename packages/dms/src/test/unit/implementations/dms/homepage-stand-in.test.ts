import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import {
  PageController,
  PageMetadata,
  RegisterPage,
  internal as pageInterfaceInternal,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import { applyConfig } from "../../../../config";
import {
  buildHomepageStandIn,
  buildPagePayload,
  internal as pageImplInternal,
} from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../../../implementations/dms/tenant-access";
import { httpRejectionOf } from "../../../helpers/http-rejection";
import { stubPageAccessModels } from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "homepage-stand-in-tenant";
const MEMBER = userFixture({ _id: "homepage-stand-in-member" });
const NOT_FOUND = 404;
const MANY_SLASHES = "/".repeat(100_000);
const MANY_SLASHES_MS = 2000;

class ReportPage extends PageController("homepage-stand-in-report", {
  displayName: "Report",
  category: pagesCategory,
}) {}

function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function reportSlug(): string {
  const slug = GetMetadata(ReportPage, PageMetadata).pageInfo?.fullSlug;
  if (!slug) throw new Error("the report page has no slug");
  return slug;
}

function standInAt(path: string, includeShared = false) {
  const { memberModel, roleModel } = stubPageAccessModels([]);
  return buildHomepageStandIn(
    path,
    MEMBER,
    memberModel,
    roleModel,
    TENANT,
    includeShared,
  );
}

describe("[unit] dms/page — the homepage address with no page served there", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
    RegisterPage()(ReportPage);
    await settle();
  });

  after(() => {
    applyConfig({ homepage: "/" });
    const { pageInfo } = GetMetadata(ReportPage, PageMetadata);
    if (pageInfo) pageInterfaceInternal.RegisterPage.unregister(pageInfo);
  });

  it("answers an empty default-layout page with no route, where the page request answers 404 (fails on the 404 whose way home leads back to it)", async () => {
    const { memberModel, roleModel } = stubPageAccessModels([]);
    const refusal = await httpRejectionOf(
      buildPagePayload("/", MEMBER, memberModel, roleModel, TENANT, false),
    );
    expect(refusal.getStatus()).to.equal(NOT_FOUND);

    const standIn = await standInAt("/", true);
    expect(standIn?.layout).to.deep.equal({
      layout: DefaultLayout(),
      components: {},
    });
    expect(standIn).to.not.have.property("route");
    expect(standIn?.shared?.siteLayoutTree.childrenOrders).to.be.an("array");
  });

  it("leaves the site layout out when the caller holds it (fails on a stand-in that ignores shared=false)", async () => {
    expect(await standInAt("/")).to.not.have.property("shared");
  });

  it("answers nothing at another unknown address (fails on a stand-in that hides every 404)", async () => {
    expect(await standInAt("/nowhere")).to.equal(undefined);
  });

  it("follows the configured homepage, written with or without its slashes (fails on a stand-in fixed at /)", async () => {
    applyConfig({ homepage: "/start/" });
    try {
      expect(await standInAt("start")).to.not.equal(undefined);
      expect(await standInAt("/")).to.equal(undefined);
    } finally {
      applyConfig({ homepage: "/" });
    }
  });

  it("reads a path of 100,000 slashes in under 2 seconds (fails on a pattern that looks for the end of the path again from each slash, 6 seconds or more)", async () => {
    const started = performance.now();
    expect(await standInAt(`a${MANY_SLASHES}a`)).to.equal(undefined);
    expect(await standInAt(MANY_SLASHES)).to.not.equal(undefined);
    expect(performance.now() - started).to.be.lessThan(MANY_SLASHES_MS);
  });

  it("answers nothing when a page is served at the homepage (fails on hiding the project's own homepage)", async () => {
    applyConfig({ homepage: reportSlug() });
    try {
      expect(await standInAt(reportSlug())).to.equal(undefined);
    } finally {
      applyConfig({ homepage: "/" });
    }
  });
});
