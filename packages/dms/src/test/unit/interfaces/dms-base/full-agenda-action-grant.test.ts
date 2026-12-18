import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { assert, expect } from "chai";
import { z } from "zod";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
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
import { stubPageAccessModels } from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "agenda-action-grant-tenant";
const PAGE_ID = "agenda-action-grant";
const PAGE_PERMISSION = `pages.${PAGE_ID}`;
const AGENDA_PERMISSION = `${PAGE_PERMISSION}.agenda`;
const EDIT_PERMISSION = `${AGENDA_PERMISSION}.edit`;
const OTHER_PAGE_ID = "agenda-action-grant-other";
const OTHER_EDIT_PERMISSION = `pages.${OTHER_PAGE_ID}.agenda.edit`;

const API_TARGET = {
  type: "api",
  url: "/api/agenda-action-grant/run",
  method: "POST",
  successMessage: "Done",
} as const;

class OtherAgendaPage extends PageController(OTHER_PAGE_ID, {
  displayName: "Agenda action grant, other",
  category: pagesCategory,
}) {
  static agenda = FullAgenda({ fetchUrl: "/api/agenda-action-grant/other" });
}

class AgendaPage extends PageController(PAGE_ID, {
  displayName: "Agenda action grant",
  category: pagesCategory,
}) {
  static agenda = FullAgenda({
    fetchUrl: "/api/agenda-action-grant",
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
        permission: OtherAgendaPage.agenda.editAction,
        target: API_TARGET,
      },
    ],
    toolbarActions: [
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
const ServedAgenda = z.object({
  eventActions: z.array(ServedAction).optional(),
  toolbarActions: z.array(ServedAction).optional(),
});

async function servedAgenda(permissions: string[]) {
  const slug = GetMetadata(AgendaPage, PageMetadata).pageInfo?.fullSlug ?? "";
  const handler = GetPageLayoutBySlug(slug);
  assert.isDefined(handler, `no layout handler registered for ${slug}`);
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  const layout = await handler({
    user: userFixture({ _id: "agenda-action-grant-user" }),
    memberModel,
    roleModel,
    tenantId: TENANT,
  });
  return ServedAgenda.parse(layout.components.agenda?.options);
}

const ids = (actions: { id: string }[] | undefined) =>
  (actions ?? []).map((action) => action.id);

describe("[unit] interfaces/dms-base — FullAgenda action grant", () => {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    RegisterPage()(OtherAgendaPage);
    RegisterPage()(AgendaPage);
    await new Promise((resolve) => setImmediate(resolve));
  });

  after(() => {
    for (const page of [AgendaPage, OtherAgendaPage]) {
      const { pageInfo } = GetMetadata(page, PageMetadata);
      if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
    }
  });

  it("serves a role holding the page and the agenda but not edit only the ungated actions (fails when a gated action is served without checking its permission)", async () => {
    const served = await servedAgenda([PAGE_PERMISSION, AGENDA_PERMISSION]);

    expect(ids(served.eventActions)).to.deep.equal(["open"]);
    expect(ids(served.toolbarActions)).to.deep.equal(["print"]);
  });

  it("serves every action to a role holding edit and the other agenda's edit (fails when the filter always drops gated actions)", async () => {
    const served = await servedAgenda([
      PAGE_PERMISSION,
      AGENDA_PERMISSION,
      EDIT_PERMISSION,
      OTHER_EDIT_PERMISSION,
    ]);

    expect(ids(served.eventActions)).to.deep.equal([
      "done",
      "open",
      "borrowed",
    ]);
    expect(ids(served.toolbarActions)).to.deep.equal(["recap", "print"]);
  });

  it("serves an action gated by another agenda's Action only to a role holding that one (fails when an Action gate resolves against the agenda instead of its own component)", async () => {
    const withEditOnly = await servedAgenda([
      PAGE_PERMISSION,
      AGENDA_PERMISSION,
      EDIT_PERMISSION,
    ]);
    const withOtherOnly = await servedAgenda([
      PAGE_PERMISSION,
      AGENDA_PERMISSION,
      OTHER_EDIT_PERMISSION,
    ]);

    expect(ids(withEditOnly.eventActions)).to.deep.equal(["done", "open"]);
    expect(ids(withOtherOnly.eventActions)).to.deep.equal(["open", "borrowed"]);
  });

  it("serves no action carrying its gate (fails when permission or permissionId is serialized into the layout)", async () => {
    const served = await servedAgenda([
      PAGE_PERMISSION,
      AGENDA_PERMISSION,
      EDIT_PERMISSION,
      OTHER_EDIT_PERMISSION,
    ]);

    for (const action of [
      ...(served.eventActions ?? []),
      ...(served.toolbarActions ?? []),
    ]) {
      expect(action).to.not.have.property("permission");
      expect(action).to.not.have.property("permissionId");
    }
  });
});
