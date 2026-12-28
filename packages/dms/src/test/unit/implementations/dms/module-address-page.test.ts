import { IsHTTPResult } from "@antelopejs/interface-api";
import { ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import {
  buildPagePayload,
  internal as pageImplInternal,
} from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../../../implementations/dms/tenant-access";
import {
  PageController,
  internal as pageInterfaceInternal,
  RegisterModule,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import { captureWarnings } from "../../../helpers/logging";
import {
  registerTestPage,
  stubPageAccessModels,
} from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "module-address-tenant";
const OWNER = userFixture({ _id: "module-address-owner", owner: true });
const LANDING_MODULE = "module-address-landing";
const ORDERED_MODULE = "module-address-ordered";

const RECORDS_MODULE = "module-address-records";
const MISDECLARED_MODULE = "module-address-misdeclared";

function modulePage(
  module: string,
  id: string,
  order: number,
  options: { urlSlug?: string; hidden?: boolean } = {},
) {
  return PageController(id, { displayName: id, module, order, ...options });
}

async function servedSlug(path: string): Promise<string | undefined> {
  const { memberModel, roleModel } = stubPageAccessModels([]);
  const payload = await buildPagePayload(
    path,
    OWNER,
    memberModel,
    roleModel,
    TENANT,
    false,
  );
  return payload.route?.fullSlug;
}

async function failureStatus(path: string): Promise<number | undefined> {
  try {
    await servedSlug(path);
  } catch (error: unknown) {
    return IsHTTPResult(error) ? error.getStatus() : undefined;
  }
  return undefined;
}

describe("[unit] implementations/dms/page — a module's own address", () => {
  const cleanups: Array<() => void> = [];

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
    RegisterModule({
      id: LANDING_MODULE,
      title: "Landing module",
      description: "Declares the page it opens on",
      icon: "i-ph-cube",
      landingPage: "overview",
    });
    RegisterModule({
      id: ORDERED_MODULE,
      title: "Ordered module",
      description: "Opens on its first page",
      icon: "i-ph-cube",
    });
    RegisterModule({
      id: MISDECLARED_MODULE,
      title: "Misdeclared module",
      description: "Declares a landing page it does not have",
      icon: "i-ph-cube",
      landingPage: "gone",
    });
    RegisterModule({
      id: RECORDS_MODULE,
      title: "Records module",
      description: "Holds a record page and a hidden page before its list",
      icon: "i-ph-cube",
    });
    cleanups.push(
      await registerTestPage(modulePage(MISDECLARED_MODULE, "only", 0)),
      await registerTestPage(
        modulePage(RECORDS_MODULE, "record", 0, { urlSlug: "list/:id" }),
      ),
      await registerTestPage(
        modulePage(RECORDS_MODULE, "wizard", 1, { hidden: true }),
      ),
      await registerTestPage(modulePage(RECORDS_MODULE, "list", 2)),
      await registerTestPage(modulePage(LANDING_MODULE, "logs", 0)),
      await registerTestPage(modulePage(LANDING_MODULE, "overview", 1)),
      await registerTestPage(modulePage(ORDERED_MODULE, "second", 2)),
      await registerTestPage(modulePage(ORDERED_MODULE, "first", 1)),
    );
  });

  after(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  it("serves the module's declared landing page", async () => {
    expect(await servedSlug(`/modules/${LANDING_MODULE}`)).to.equal(
      `/modules/${LANDING_MODULE}/overview`,
    );
  });

  it("warns once of a landing page the module does not have, however often its address is asked (fails when every request logs it)", async () => {
    const captured = captureWarnings();
    try {
      await servedSlug(`/modules/${MISDECLARED_MODULE}`);
      await servedSlug(`/modules/${MISDECLARED_MODULE}`);
    } finally {
      captured.restore();
    }

    expect(
      captured.messages.filter((message) => message.includes("landingPage")),
    ).to.have.lengthOf(1);
  });

  it("serves the module's first page when it declares no landing page", async () => {
    expect(await servedSlug(`/modules/${ORDERED_MODULE}/`)).to.equal(
      `/modules/${ORDERED_MODULE}/first`,
    );
  });

  it("opens on a page the menu shows, not on a record or a hidden page (fails when the lowest order alone decides)", async () => {
    expect(await servedSlug(`/modules/${RECORDS_MODULE}`)).to.equal(
      `/modules/${RECORDS_MODULE}/list`,
    );
  });

  it("answers 404 for a name every object has (fails when it is looked up on the prototype)", async () => {
    expect(await failureStatus("/modules/constructor")).to.equal(404);
  });

  it("still answers 404 for a module that is not registered", async () => {
    expect(await failureStatus("/modules/module-address-unknown")).to.equal(
      404,
    );
  });

  it("still answers 404 for an unknown page inside a module", async () => {
    expect(await failureStatus(`/modules/${LANDING_MODULE}/missing`)).to.equal(
      404,
    );
  });
});
