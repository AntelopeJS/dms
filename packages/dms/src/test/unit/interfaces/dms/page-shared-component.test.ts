import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import {
  Events,
  type ModuleExecutionContext,
  RunWithModuleContext,
} from "@antelopejs/interface-core/modules";
import { ComponentBuilder } from "@antelopejs/interface-dms/component";
import {
  GetPermissionId,
  internal as pageInterfaceInternal,
  PageController,
  PageMetadata,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import { GetPermission } from "@antelopejs/interface-dms/permissions";
import { expect } from "chai";
import { internal as pageImplInternal } from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import { registerTestPage } from "../../../helpers/page-access";

const FIRST = "pages.shared-first.panel";
const SECOND = "pages.shared-second.panel";

function pageShowing(id: string, panel: ComponentBuilder): ControllerClass {
  const page = class extends PageController(id, {
    displayName: id,
    category: pagesCategory,
  }) {};
  GetMetadata(page, PageMetadata).SetComponent("panel", panel);
  return page;
}

const FIRST_MODULE = { module: "shared-first", owner: "shared-first#1" };
const SECOND_MODULE = { module: "shared-second", owner: "shared-second#1" };

function stopModule(context: ModuleExecutionContext): void {
  RunWithModuleContext(context, () =>
    Events.ModuleDestroyed.emit(context.module),
  );
}

/** Registers one panel, which has an `edit` action, on a page of each module. */
async function sharedPanel() {
  const panel = new ComponentBuilder("shared-panel")
    .options({})
    .meta({ name: "Panel" })
    .action("edit", { title: "Edit" });
  const dropFirst = await RunWithModuleContext(FIRST_MODULE, () =>
    registerTestPage(pageShowing("shared-first", panel)),
  );
  const dropSecond = await RunWithModuleContext(SECOND_MODULE, () =>
    registerTestPage(pageShowing("shared-second", panel)),
  );
  return { panel, dropFirst, dropSecond };
}

const isGrantable = async (id: string) =>
  (await GetPermission(id)) !== undefined;

describe("[unit] interfaces/dms/page — a component two pages show", () => {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
  });

  it("takes its permissions from the page left when the first one goes (fails when they go with the first page, which refuses the component's routes to everyone)", async () => {
    const { panel, dropFirst, dropSecond } = await sharedPanel();
    expect(GetPermissionId(panel)).to.equal(FIRST);

    stopModule(FIRST_MODULE);
    dropFirst();

    expect(GetPermissionId(panel)).to.equal(SECOND);
    expect(panel.getAction("edit")?.permissionId).to.equal(`${SECOND}.edit`);
    expect(await isGrantable(`${SECOND}.edit`)).to.equal(true);
    expect(await isGrantable(`${FIRST}.edit`)).to.equal(false);

    dropSecond();

    expect(GetPermissionId(panel)).to.equal(undefined);
    expect(await isGrantable(`${SECOND}.edit`)).to.equal(false);
  });

  it("keeps its permissions when the second page goes (fails when that page drops the actions registered under the first)", async () => {
    const { panel, dropFirst, dropSecond } = await sharedPanel();

    dropSecond();

    expect(GetPermissionId(panel)).to.equal(FIRST);
    expect(await isGrantable(`${FIRST}.edit`)).to.equal(true);

    dropFirst();

    expect(await isGrantable(`${FIRST}.edit`)).to.equal(false);
  });
});
