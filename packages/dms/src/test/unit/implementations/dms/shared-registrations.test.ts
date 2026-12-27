import { ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import {
  buildSiteLayoutPayload,
  internal as pageImplInternal,
} from "../../../../implementations/dms/page";
import { pageStructureVersion } from "../../../../implementations/dms/services";
import {
  getQuickActionsForUser,
  internal as quickActionsImpl,
} from "../../../../implementations/dms/quick-actions";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../../../implementations/dms/tenant-access";
import {
  PageController,
  internal as pageInterfaceInternal,
  pagesCategory,
  RegisterDynamicMenuProvider,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import {
  registerTestPage,
  stubPageAccessModels,
} from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const OWNER = userFixture({ _id: "shared-registrations-owner", owner: true });

async function menuEntries(): Promise<string[]> {
  const { memberModel, roleModel } = stubPageAccessModels([]);
  const { siteLayoutTree } = await buildSiteLayoutPayload(
    OWNER,
    memberModel,
    roleModel,
    "shared-registrations-tenant",
  );
  return siteLayoutTree.children.pages?.childrenOrders ?? [];
}

const registerPage = (
  id: string,
  options: { urlSlug?: string; hidden?: boolean },
) =>
  registerTestPage(
    PageController(id, {
      displayName: id,
      category: pagesCategory,
      ...options,
    }),
  );

describe("[unit] implementations/dms — what several modules register at one place", () => {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
  });

  it("drops the menu entry of a page whose slug a second page took (fails when only the page that holds the slug leaves the menu)", async () => {
    const urlSlug = "shared-registrations-shared";
    const unregisterFirst = await registerPage("replaced-first", { urlSlug });
    const unregisterSecond = await registerPage("replaced-second", { urlSlug });

    unregisterFirst();
    const left = await menuEntries();
    unregisterSecond();

    expect(left)
      .to.include("replaced-second")
      .and.not.include("replaced-first");
    expect(await menuEntries()).to.not.include("replaced-second");
  });

  it("serves the menu without the entries of a provider that answers a link no address can hold (fails when the error refuses the whole layout)", async () => {
    const urlSlug = "shared-registrations-record/:id";
    const unregister = await registerPage("shared-record", { urlSlug });
    const provide = (id: string, recordId: string) =>
      RegisterDynamicMenuProvider(pagesCategory.fullId, async () => [
        {
          id,
          displayName: id,
          fullSlug: `/${urlSlug}`,
          params: { id: recordId },
        },
      ]);
    const disposals = [
      provide("broken", "half a pair \ud83d"),
      provide("sound", "1"),
    ];
    try {
      expect(await menuEntries())
        .to.include("sound")
        .and.not.include("broken");
    } finally {
      for (const dispose of disposals) dispose();
      unregister();
    }
  });

  it("moves the structure version for a hidden page (fails when only what the menu shows moves it)", async () => {
    const before = pageStructureVersion();
    const unregister = await registerPage("replaced-hidden", { hidden: true });
    const registered = pageStructureVersion();
    unregister();

    expect(registered).to.not.equal(before);
    expect(pageStructureVersion()).to.not.equal(registered);
  });

  it("keeps a quick-action category two modules share until both unload (fails when the first to unload removes it)", async () => {
    const { RegisterQuickAction, RegisterQuickActionCategory } =
      quickActionsImpl;
    const [first, second] = ["First", "Second"].map((displayName) => ({
      id: "replaced-create",
      displayName,
    }));
    const action = {
      id: "replaced-action",
      displayName: "Create",
      icon: "i-ph-plus",
      category: second,
      target: {
        type: "event" as const,
        name: "replaced",
        page: PageController("replaced-target", {
          displayName: "Target",
          category: pagesCategory,
        }),
      },
    };
    const served = async () => {
      const { actions, categories } = await getQuickActionsForUser(
        async () => ({
          type: "event",
          name: "replaced",
        }),
      );
      return {
        category: categories["replaced-create"]?.displayName,
        hasAction: "replaced-create:replaced-action" in actions,
      };
    };
    RegisterQuickActionCategory.register(first);
    RegisterQuickActionCategory.register(second);
    RegisterQuickAction.register(action);
    try {
      expect(await served()).to.deep.equal({
        category: "First",
        hasAction: true,
      });
      RegisterQuickActionCategory.unregister(first);
      expect(await served()).to.deep.equal({
        category: "Second",
        hasAction: true,
      });
    } finally {
      RegisterQuickAction.unregister(action);
      RegisterQuickActionCategory.unregister(second);
    }
    expect(await served()).to.deep.equal({
      category: undefined,
      hasAction: false,
    });
  });
});
