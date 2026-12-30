import { ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import { buildSiteLayoutPayload } from "../../../../implementations/dms/page";
import * as quickActionsImpl from "../../../../implementations/dms/quick-actions";
import { ComponentBuilder } from "@antelopejs/interface-dms/component";
import { PageController, pagesCategory } from "@antelopejs/interface-dms/page";
import {
  QuickAction,
  QuickActionCategory,
  internal as quickActionsInterface,
} from "@antelopejs/interface-dms/quick-actions";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import {
  denyingTenantGate,
  implementPageInterfaces,
  registerPageWithComponents,
  releaseTenantGate,
  stubPageAccessModels,
} from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const DENIED_TENANT = "of-denied-tenant";
const CATEGORY_ID = "of-category";
const RECOVERY_PAGE_ID = "pages.of-recovery";
const RECOVERY_ADD_PERMISSION = `${RECOVERY_PAGE_ID}.invoices.add`;

const gateInfo = denyingTenantGate("of-gate", DENIED_TENANT, "of.suspended");

type ServedAction = Awaited<
  ReturnType<typeof buildSiteLayoutPayload>
>["quickActions"]["actions"][string];

function openFormComponent(
  actions: Record<string, ServedAction>,
  id: string,
): string | undefined {
  const target = Object.hasOwn(actions, id) ? actions[id]?.target : undefined;
  return target?.type === "openForm" ? target.component : undefined;
}

function formCapableComponent(name: string): ComponentBuilder<unknown> {
  const component = CustomComponent(name).meta({ name });
  component.action("add", { title: "Add" });
  return component;
}

class PageOfRecovery extends PageController("of-recovery", {
  displayName: "Recovery",
  category: pagesCategory,
  bypassTenantAccessGate: true,
}) {
  static invoices = formCapableComponent("OfInvoices");
}

class PageOfAmbiguous extends PageController("of-ambiguous", {
  displayName: "Ambiguous",
  category: pagesCategory,
}) {
  static first = formCapableComponent("OfFirst");
  static second = formCapableComponent("OfSecond");
}

class PageOfNested extends PageController("of-nested", {
  displayName: "Nested",
  category: pagesCategory,
}) {
  static content = CustomComponent("OfContent").child(
    "invoices",
    formCapableComponent("OfNestedInvoices"),
  );
}

async function actionsFor(grantedPermissions: string[], tenantId: string) {
  const { memberModel, roleModel } = stubPageAccessModels(grantedPermissions);
  const payload = await buildSiteLayoutPayload(
    userFixture({ _id: "of-member" }),
    memberModel,
    roleModel,
    tenantId,
  );
  return payload.quickActions.actions;
}

const cleanups: Array<() => void> = [];

async function registerFixtures() {
  implementPageInterfaces();
  ImplementInterface(quickActionsInterface, quickActionsImpl.internal);

  cleanups.push(
    await registerPageWithComponents(PageOfRecovery, {
      invoices: PageOfRecovery.invoices,
    }),
  );
  cleanups.push(
    await registerPageWithComponents(PageOfAmbiguous, {
      first: PageOfAmbiguous.first,
      second: PageOfAmbiguous.second,
    }),
  );
  cleanups.push(
    await registerPageWithComponents(PageOfNested, {
      content: PageOfNested.content,
    }),
  );

  const category = QuickActionCategory(CATEGORY_ID, {
    displayName: "Open form",
  });
  const registered = [
    QuickAction("of-recovery", {
      category,
      displayName: "New invoice",
      icon: "i-ph-plus",
      target: { type: "openForm", page: PageOfRecovery },
    }),
    QuickAction("of-ambiguous", {
      category,
      displayName: "New something",
      icon: "i-ph-plus",
      target: { type: "openForm", page: PageOfAmbiguous },
    }),
    QuickAction("of-named", {
      category,
      displayName: "New second",
      icon: "i-ph-plus",
      target: {
        type: "openForm",
        page: PageOfAmbiguous,
        component: PageOfAmbiguous.second,
      },
    }),
    QuickAction("of-nested", {
      category,
      displayName: "New nested invoice",
      icon: "i-ph-plus",
      target: {
        type: "openForm",
        page: PageOfNested,
        component: PageOfNested.content.targetChild("invoices"),
      },
    }),
  ];
  for (const info of registered) {
    cleanups.push(() =>
      quickActionsInterface.RegisterQuickAction.unregister(info),
    );
  }
  cleanups.push(() =>
    quickActionsInterface.RegisterQuickActionCategory.unregister(category),
  );

  tenantAccessInterface.RegisterTenantAccessGate(gateInfo);
}

describe("[unit] implementations/dms/quick-actions — openForm targets", () => {
  before(registerFixtures);

  after(() => releaseTenantGate(gateInfo, cleanups));

  it("keeps a recovery page's form while the gate denies the tenant", async () => {
    const actions = await actionsFor(
      [RECOVERY_PAGE_ID, RECOVERY_ADD_PERMISSION],
      DENIED_TENANT,
    );

    expect(openFormComponent(actions, `${CATEGORY_ID}:of-recovery`)).to.equal(
      "invoices",
    );
  });

  it("still requires the component's add permission on a recovery page", async () => {
    const actions = await actionsFor([RECOVERY_PAGE_ID], DENIED_TENANT);

    expect(actions).to.not.have.property(`${CATEGORY_ID}:of-recovery`);
  });

  it("refuses to serve an unnamed target on a page with several forms", async () => {
    const actions = await actionsFor(
      [
        "pages.of-ambiguous.first.add",
        "pages.of-ambiguous.second.add",
        "pages.of-ambiguous",
      ],
      "of-allowed-tenant",
    );

    expect(actions).to.not.have.property(`${CATEGORY_ID}:of-ambiguous`);
  });

  it("serves the named one on that same page", async () => {
    const actions = await actionsFor(
      ["pages.of-ambiguous.second.add", "pages.of-ambiguous"],
      "of-allowed-tenant",
    );

    expect(openFormComponent(actions, `${CATEGORY_ID}:of-named`)).to.equal(
      "second",
    );
  });

  it("serves a targeted child with its frontend component id", async () => {
    const actions = await actionsFor(
      ["pages.of-nested", "pages.of-nested.content.invoices.add"],
      "of-allowed-tenant",
    );

    expect(openFormComponent(actions, `${CATEGORY_ID}:of-nested`)).to.equal(
      "content-child-invoices",
    );
  });
});
