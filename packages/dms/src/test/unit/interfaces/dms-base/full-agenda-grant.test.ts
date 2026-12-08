import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { assert, expect } from "chai";
import { z } from "zod";
import * as guardsImpl from "../../../../implementations/dms/guards";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as dmsAuthImpl from "../../../../implementations/dms-auth";
import type { TenantTokenInput } from "@antelopejs/interface-dms/auth";
import { FullAgenda } from "@antelopejs/interface-dms/base/full-agenda";
import * as pageInterface from "@antelopejs/interface-dms/page";
import {
  GetPageLayoutBySlug,
  PageController,
  PageMetadata,
  pagesCategory,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import { httpRejectionOf } from "../../../helpers/http-rejection";
import { stubPageAccessModels } from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "agenda-grant-tenant";
const PAGE_ID = "agenda-grant";
const PAGE_PERMISSION = `pages.${PAGE_ID}`;
const AGENDA_PERMISSION = `${PAGE_PERMISSION}.agenda`;
const EDIT_PERMISSION = `${AGENDA_PERMISSION}.edit`;
const HTTP_FORBIDDEN = 403;

const AGENDA_OPTIONS = {
  fetchUrl: "/api/agenda-grant",
  saveUrl: "/api/agenda-grant/save",
};

class AgendaPage extends PageController(PAGE_ID, {
  displayName: "Agenda grant",
  category: pagesCategory,
}) {
  static agenda = FullAgenda(AGENDA_OPTIONS);
}

const ServedAgenda = z.object({
  saveUrl: z.string().optional(),
  fetchUrl: z.string().optional(),
});

/** What a role holding `permissions` is served for the agenda of `AgendaPage`. */
async function servedAgenda(permissions: string[]) {
  const slug = GetMetadata(AgendaPage, PageMetadata).pageInfo?.fullSlug ?? "";
  const handler = GetPageLayoutBySlug(slug);
  assert.isDefined(handler, `no layout handler registered for ${slug}`);
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  const layout = await handler({
    user: userFixture({ _id: "agenda-grant-user" }),
    memberModel,
    roleModel,
    tenantId: TENANT,
  });
  return ServedAgenda.parse(layout.components.agenda?.options);
}

describe("[unit] interfaces/dms-base — FullAgenda grant", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    RegisterPage()(AgendaPage);
    await new Promise((resolve) => setImmediate(resolve));
  });

  after(() => {
    const { pageInfo } = GetMetadata(AgendaPage, PageMetadata);
    if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
  });

  it("serves a role that holds the page and the agenda but not its edit action a read-only agenda (fails when saveUrl is served without checking the grant)", async () => {
    const served = await servedAgenda([PAGE_PERMISSION, AGENDA_PERMISSION]);

    expect(served).to.not.have.property("saveUrl");
    expect(served.fetchUrl).to.equal(AGENDA_OPTIONS.fetchUrl);
  });

  it("serves the save route to a role holding the edit action (fails when the filter always withholds it)", async () => {
    const served = await servedAgenda([
      PAGE_PERMISSION,
      AGENDA_PERMISSION,
      EDIT_PERMISSION,
    ]);

    expect(served.saveUrl).to.equal(AGENDA_OPTIONS.saveUrl);
    expect(served.fetchUrl).to.equal(AGENDA_OPTIONS.fetchUrl);
  });

  it("registers the edit action under the agenda's permission with no dependency (fails when the action sits elsewhere or depends on a list action the agenda lacks)", async () => {
    expect(AgendaPage.agenda.editAction.permissionId).to.equal(EDIT_PERMISSION);
    const permission =
      await permissionsInterface.GetPermission(EDIT_PERMISSION);

    expect(permission).to.not.equal(undefined);
    expect(permission?.dependencies ?? []).to.deep.equal([]);
  });

  it("guards a route with editAction: a user without the edit permission is refused naming it (fails when the guard targets another permission)", async () => {
    const previousValidator = dmsAuthImpl.internal.AuthUserValidator;
    Object.defineProperty(dmsAuthImpl.internal, "AuthUserValidator", {
      configurable: true,
      value: async () => ({ _id: "agenda-grant-user" }),
    });
    try {
      const token: TenantTokenInput = {
        id: "agenda-grant-user",
        rawToken: "agenda-grant-token",
        tenantId: "",
      };
      const error = await httpRejectionOf(
        guardsImpl.internal.AuthUserWithPermissionValidator(
          AgendaPage.agenda.editAction,
          token,
        ),
      );

      expect(error.getStatus()).to.equal(HTTP_FORBIDDEN);
      expect(JSON.parse(String(error.getBody()))).to.deep.equal({
        message: "$dms.refusals.permissions.missing_permission",
        params: { permissionId: EDIT_PERMISSION },
      });
    } finally {
      Object.defineProperty(dmsAuthImpl.internal, "AuthUserValidator", {
        configurable: true,
        value: previousValidator,
      });
    }
  });
});
