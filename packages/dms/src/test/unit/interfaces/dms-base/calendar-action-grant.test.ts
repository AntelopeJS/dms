import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { assert, expect } from "chai";
import { z } from "zod";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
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
import { stubPageAccessModels } from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "calendar-action-grant-tenant";
const PAGE_ID = "calendar-action-grant";
const PAGE_PERMISSION = `pages.${PAGE_ID}`;
const CALENDAR_PERMISSION = `${PAGE_PERMISSION}.calendar`;
const EDIT_PERMISSION = `${CALENDAR_PERMISSION}.edit`;
const OTHER_PAGE_ID = "calendar-action-grant-other";
const OTHER_EDIT_PERMISSION = `pages.${OTHER_PAGE_ID}.calendar.edit`;

const API_TARGET = {
  type: "api",
  url: "/api/calendar-action-grant/run",
  method: "POST",
  successMessage: "Done",
} as const;

class OtherCalendarPage extends PageController(OTHER_PAGE_ID, {
  displayName: "Calendar action grant, other",
  category: pagesCategory,
}) {
  static calendar = Calendar({
    source: { fetchUrl: "/api/calendar-action-grant/other" },
  });
}

class CalendarPage extends PageController(PAGE_ID, {
  displayName: "Calendar action grant",
  category: pagesCategory,
}) {
  static calendar = Calendar({
    source: { fetchUrl: "/api/calendar-action-grant" },
    eventActions: [
      {
        id: "done",
        label: "Mark as done",
        permission: "edit",
        target: API_TARGET,
      },
      { id: "open", label: "Open", target: API_TARGET },
      {
        id: "borrowed",
        label: "Borrowed",
        permission: OtherCalendarPage.calendar.editAction,
        target: API_TARGET,
      },
    ],
    customButtons: [
      {
        id: "recap",
        label: "Recap",
        permissionId: EDIT_PERMISSION,
        target: API_TARGET,
      },
      { id: "print", label: "Print", target: API_TARGET },
    ],
  });
}

const ServedAction = z.object({ id: z.string() }).passthrough();
const ServedCalendar = z.object({
  eventActions: z.array(ServedAction).optional(),
  customButtons: z.array(ServedAction).optional(),
});

async function servedCalendar(permissions: string[]) {
  const slug = GetMetadata(CalendarPage, PageMetadata).pageInfo?.fullSlug ?? "";
  const handler = GetPageLayoutBySlug(slug);
  assert.isDefined(handler, `no layout handler registered for ${slug}`);
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  const layout = await handler({
    user: userFixture({ _id: "calendar-action-grant-user" }),
    memberModel,
    roleModel,
    tenantId: TENANT,
  });
  return ServedCalendar.parse(layout.components.calendar?.options);
}

const ids = (actions: { id: string }[] | undefined) =>
  (actions ?? []).map((action) => action.id);

describe("[unit] interfaces/dms-base — Calendar action grant", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    RegisterPage()(OtherCalendarPage);
    RegisterPage()(CalendarPage);
    await new Promise((resolve) => setImmediate(resolve));
  });

  after(() => {
    for (const page of [CalendarPage, OtherCalendarPage]) {
      const { pageInfo } = GetMetadata(page, PageMetadata);
      if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
    }
  });

  it("serves a role holding the page and the calendar but not edit only the ungated actions (fails when a gated action is served without checking its permission)", async () => {
    const served = await servedCalendar([PAGE_PERMISSION, CALENDAR_PERMISSION]);

    expect(ids(served.eventActions)).to.deep.equal(["open"]);
    expect(ids(served.customButtons)).to.deep.equal(["print"]);
  });

  it("serves every action to a role holding edit and the other calendar's edit (fails when the filter always drops gated actions)", async () => {
    const served = await servedCalendar([
      PAGE_PERMISSION,
      CALENDAR_PERMISSION,
      EDIT_PERMISSION,
      OTHER_EDIT_PERMISSION,
    ]);

    expect(ids(served.eventActions)).to.deep.equal([
      "done",
      "open",
      "borrowed",
    ]);
    expect(ids(served.customButtons)).to.deep.equal(["recap", "print"]);
  });

  it("serves an action gated by another calendar's Action only to a role holding that one (fails when an Action gate resolves against the calendar instead of its own component)", async () => {
    const withEditOnly = await servedCalendar([
      PAGE_PERMISSION,
      CALENDAR_PERMISSION,
      EDIT_PERMISSION,
    ]);
    const withOtherOnly = await servedCalendar([
      PAGE_PERMISSION,
      CALENDAR_PERMISSION,
      OTHER_EDIT_PERMISSION,
    ]);

    expect(ids(withEditOnly.eventActions)).to.deep.equal(["done", "open"]);
    expect(ids(withOtherOnly.eventActions)).to.deep.equal(["open", "borrowed"]);
  });

  it("serves no action carrying its gate (fails when permission or permissionId is serialized into the layout)", async () => {
    const served = await servedCalendar([
      PAGE_PERMISSION,
      CALENDAR_PERMISSION,
      EDIT_PERMISSION,
      OTHER_EDIT_PERMISSION,
    ]);

    for (const action of [
      ...(served.eventActions ?? []),
      ...(served.customButtons ?? []),
    ]) {
      expect(action).to.not.have.property("permission");
      expect(action).to.not.have.property("permissionId");
    }
  });
});
