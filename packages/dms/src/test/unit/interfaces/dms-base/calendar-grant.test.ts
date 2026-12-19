import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { assert, expect } from "chai";
import { z } from "zod";
import * as guardsImpl from "../../../../implementations/dms/guards";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as dmsAuthImpl from "../../../../implementations/dms-auth";
import type { TenantTokenInput } from "@antelopejs/interface-dms/auth";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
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

const TENANT = "calendar-grant-tenant";
const PAGE_ID = "calendar-grant";
const PAGE_PERMISSION = `pages.${PAGE_ID}`;
const CALENDAR_PERMISSION = `${PAGE_PERMISSION}.calendar`;
const EDIT_PERMISSION = `${CALENDAR_PERMISSION}.edit`;
const HTTP_FORBIDDEN = 403;

const CALENDAR_OPTIONS = {
  source: {
    fetchUrl: "/api/calendar-grant",
    saveUrl: "/api/calendar-grant/save",
  },
};

class CalendarPage extends PageController(PAGE_ID, {
  displayName: "Calendar grant",
  category: pagesCategory,
}) {
  static calendar = Calendar(CALENDAR_OPTIONS);
}

const ServedCalendar = z.object({
  source: z
    .object({
      saveUrl: z.string().optional(),
      fetchUrl: z.string().optional(),
    })
    .optional(),
});

async function servedCalendar(permissions: string[]) {
  const slug = GetMetadata(CalendarPage, PageMetadata).pageInfo?.fullSlug ?? "";
  const handler = GetPageLayoutBySlug(slug);
  assert.isDefined(handler, `no layout handler registered for ${slug}`);
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  const layout = await handler({
    user: userFixture({ _id: "calendar-grant-user" }),
    memberModel,
    roleModel,
    tenantId: TENANT,
  });
  return ServedCalendar.parse(layout.components.calendar?.options);
}

describe("[unit] interfaces/dms-base — Calendar grant", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    RegisterPage()(CalendarPage);
    await new Promise((resolve) => setImmediate(resolve));
  });

  after(() => {
    const { pageInfo } = GetMetadata(CalendarPage, PageMetadata);
    if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
  });

  it("serves a role that holds the page and the calendar but not its edit action a read-only calendar (fails when source.saveUrl is served without checking the grant, or the filter drops the whole source)", async () => {
    const served = await servedCalendar([PAGE_PERMISSION, CALENDAR_PERMISSION]);

    expect(served.source).to.not.have.property("saveUrl");
    expect(served.source?.fetchUrl).to.equal(CALENDAR_OPTIONS.source.fetchUrl);
  });

  it("serves the save route to a role holding the edit action (fails when the filter always withholds it)", async () => {
    const served = await servedCalendar([
      PAGE_PERMISSION,
      CALENDAR_PERMISSION,
      EDIT_PERMISSION,
    ]);

    expect(served.source?.saveUrl).to.equal(CALENDAR_OPTIONS.source.saveUrl);
    expect(served.source?.fetchUrl).to.equal(CALENDAR_OPTIONS.source.fetchUrl);
  });

  it("registers the edit action under the calendar's permission with no dependency (fails when the action sits elsewhere or depends on a list action the calendar lacks)", async () => {
    expect(CalendarPage.calendar.editAction.permissionId).to.equal(
      EDIT_PERMISSION,
    );
    const permission =
      await permissionsInterface.GetPermission(EDIT_PERMISSION);

    expect(permission).to.not.equal(undefined);
    expect(permission?.dependencies ?? []).to.deep.equal([]);
  });

  it("guards a route with editAction: a user without the edit permission is refused naming it (fails when the guard targets another permission)", async () => {
    const previousValidator = dmsAuthImpl.internal.AuthUserValidator;
    Object.defineProperty(dmsAuthImpl.internal, "AuthUserValidator", {
      configurable: true,
      value: async () => ({ _id: "calendar-grant-user" }),
    });
    try {
      const token: TenantTokenInput = {
        id: "calendar-grant-user",
        rawToken: "calendar-grant-token",
        tenantId: "",
      };
      const error = await httpRejectionOf(
        guardsImpl.internal.AuthUserWithPermissionValidator(
          CalendarPage.calendar.editAction,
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
