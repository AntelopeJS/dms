import type {
  ControllerClass,
  RequestContext,
} from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import {
  internal as pageImplInternal,
  buildPagePayload,
  buildSiteLayoutPayload,
} from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../../../implementations/dms/tenant-access";
import type {
  ComponentBuilder,
  NavBadgeSource,
} from "@antelopejs/interface-dms/component";
import {
  PageController,
  type PageExtensionInfo,
  PageMetadata,
  internal as pageInterfaceInternal,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import type { Tone } from "@antelopejs/interface-dms/base/types/tone";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import { Section } from "@antelopejs/interface-dms/base/section";
import {
  registerTestPage,
  stubPageAccessModels,
} from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";
import { requestContextFixture } from "../../../helpers/request-context";
import { settle } from "../../interfaces/dms/page-extension.helpers";

const TENANT = "nb-tenant";
const USER = userFixture({ _id: "nb-member" });
const REQUEST = requestContextFixture(new URL("http://localhost/dms/page"));

const counting = (count: number): NavBadgeSource => ({
  count: async () => count,
});

const toned = (count: number, tone: Tone): NavBadgeSource => ({
  count: async () => ({ count, tone }),
});

function publishing(
  name: string,
  ...sources: NavBadgeSource[]
): ComponentBuilder<unknown> {
  const component = CustomComponent(name).meta({ name });
  for (const source of sources) component.navBadge(source);
  return component;
}

class PageNbMembers extends PageController("nb-members", {
  displayName: "Members",
  category: pagesCategory,
}) {
  static table = publishing("NbMembersTable", counting(7));
}

class PageNbInvites extends PageController("nb-invites", {
  displayName: "Invitations",
  category: pagesCategory,
}) {
  static section = Section().child(
    "table",
    publishing("NbInvitesTable", counting(0), {
      page: PageNbMembers,
      count: async () => 9,
    }),
  );
}

class PageNbFailing extends PageController("nb-failing", {
  displayName: "Failing",
  category: pagesCategory,
}) {
  static table = publishing("NbFailingTable", {
    count: async () => {
      throw new Error("403");
    },
  });
}

class PageNbRefusing extends PageController("nb-refusing", {
  displayName: "Refusing",
  category: pagesCategory,
}) {
  static table = publishing("NbRefusingTable", {
    count: () => {
      throw new Error("403");
    },
  });
}

class PageNbToned extends PageController("nb-toned", {
  displayName: "Toned",
  category: pagesCategory,
}) {
  static table = publishing("NbTonedTable", toned(2, "warning"));
}

class PageNbCombined extends PageController("nb-combined", {
  displayName: "Combined",
  category: pagesCategory,
}) {
  static section = Section()
    .child(
      "first",
      publishing("NbCombinedFirst", toned(1, "success"), counting(3)),
    )
    .child(
      "second",
      publishing("NbCombinedSecond", toned(2, "error"), toned(0, "error")),
    );
}

class PageNbStatic extends PageController("nb-static", {
  displayName: "Static",
  category: pagesCategory,
  badge: "new",
}) {
  static table = publishing("NbStaticTable", counting(4));
}

const EXTENSION: PageExtensionInfo = {
  extensionName: "NbExtension",
  targetFullId: "pages.nb-toned",
  components: [
    {
      key: "extra",
      component: publishing("NbExtraBlock", counting(5)),
      side: "end",
      order: 0,
    },
  ],
};

async function registerPage(
  page: ControllerClass,
  components: Record<string, ComponentBuilder<unknown>>,
): Promise<() => void> {
  const meta = GetMetadata(page, PageMetadata);
  for (const [key, component] of Object.entries(components)) {
    meta.SetComponent(key, component);
  }
  return registerTestPage(page);
}

interface ServedBadge {
  badge?: string;
  badgeTone?: Tone;
}

/** The badges a page visit carries (`navBadges`), by page full id. */
async function servedBadgesFor(
  grantedPermissions: string[],
  requestContext: RequestContext | null = REQUEST,
): Promise<Record<string, ServedBadge>> {
  const { memberModel, roleModel } = stubPageAccessModels(grantedPermissions);
  const { navBadges: badges } = await buildPagePayload(
    "/nb-invites",
    USER,
    memberModel,
    roleModel,
    TENANT,
    false,
    requestContext ?? undefined,
  );
  return Object.fromEntries(
    Object.entries(badges).map(([fullId, { badge, tone }]) => [
      fullId,
      { badge, badgeTone: tone },
    ]),
  );
}

/** The badges the site layout's tree serves, by page full id. */
async function menuBadgesFor(
  grantedPermissions: string[],
): Promise<Record<string, string | undefined>> {
  const { memberModel, roleModel } = stubPageAccessModels(grantedPermissions);
  const payload = await buildSiteLayoutPayload(
    USER,
    memberModel,
    roleModel,
    TENANT,
  );
  const pages = payload.siteLayoutTree.children.pages?.children ?? {};
  return Object.fromEntries(
    Object.values(pages).map((page) => [page.fullId, page.badge]),
  );
}

async function badgesFor(
  grantedPermissions: string[],
  requestContext: RequestContext | null = REQUEST,
): Promise<Record<string, string | undefined>> {
  const served = await servedBadgesFor(grantedPermissions, requestContext);
  return Object.fromEntries(
    Object.entries(served).map(([fullId, { badge }]) => [fullId, badge]),
  );
}

describe("[unit] implementations/dms/page — navigation badges of a page visit", () => {
  const cleanups: Array<() => void> = [];

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(tenantAccessInterface, tenantAccessImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
    cleanups.push(
      await registerPage(PageNbMembers, { table: PageNbMembers.table }),
      await registerPage(PageNbInvites, { section: PageNbInvites.section }),
      await registerPage(PageNbFailing, { table: PageNbFailing.table }),
      await registerPage(PageNbRefusing, { table: PageNbRefusing.table }),
      await registerPage(PageNbStatic, { table: PageNbStatic.table }),
      await registerPage(PageNbToned, { table: PageNbToned.table }),
      await registerPage(PageNbCombined, { section: PageNbCombined.section }),
    );
  });

  after(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  const ALL_PAGES = [
    "pages.nb-members",
    "pages.nb-invites",
    "pages.nb-failing",
    "pages.nb-static",
    "pages.nb-toned",
    "pages.nb-combined",
  ];

  it("shows the count a page publishes for itself, nested or not, but not zero", async () => {
    const badges = await badgesFor(ALL_PAGES);

    expect(badges["pages.nb-toned"]).to.equal("2");
    expect(badges["pages.nb-invites"]).to.equal(undefined);
  });

  it("adds up the counts several components publish for one page", async () => {
    const badges = await badgesFor(ALL_PAGES);

    expect(badges["pages.nb-members"]).to.equal("16");
  });

  it("keeps the other pages' badges when a count throws before it returns a promise (fails when only a rejection is caught)", async () => {
    const badges = await badgesFor([...ALL_PAGES, "pages.nb-refusing"]);

    expect(badges["pages.nb-refusing"]).to.equal(undefined);
    expect(badges["pages.nb-members"]).to.equal("16");
  });

  it("adds the count of a block an extension places on the page, until the extension leaves (fails when only the page's own components are read)", async () => {
    pageInterfaceInternal.RegisterPageExtension.register(EXTENSION);
    await settle();
    try {
      const badges = await badgesFor(ALL_PAGES);
      expect(badges["pages.nb-toned"]).to.equal("7");
    } finally {
      pageInterfaceInternal.RegisterPageExtension.unregister(EXTENSION);
      await settle();
    }
    const badges = await badgesFor(ALL_PAGES);
    expect(badges["pages.nb-toned"]).to.equal("2");
  });

  it("serves a bare count without a tone, drawn neutral", async () => {
    const served = await servedBadgesFor(ALL_PAGES);

    expect(served["pages.nb-members"]).to.deep.equal({
      badge: "16",
      badgeTone: undefined,
    });
  });

  it("serves the tone a count gives next to it", async () => {
    const served = await servedBadgesFor(ALL_PAGES);

    expect(served["pages.nb-toned"]).to.deep.equal({
      badge: "2",
      badgeTone: "warning",
    });
  });

  it("draws the counts of one page in the strongest tone of those that count", async () => {
    const served = await servedBadgesFor(ALL_PAGES);

    expect(served["pages.nb-combined"]).to.deep.equal({
      badge: "6",
      badgeTone: "error",
    });
  });

  it("leaves a page's declared badge to the menu, and drops a count that fails", async () => {
    const badges = await badgesFor(ALL_PAGES);

    expect(badges["pages.nb-static"]).to.equal(undefined);
    expect((await menuBadgesFor(ALL_PAGES))["pages.nb-static"]).to.equal("new");
    expect(badges["pages.nb-failing"]).to.equal(undefined);
  });

  it("keeps the counts out of the site layout a browser keeps for minutes", async () => {
    const badges = await menuBadgesFor(ALL_PAGES);

    expect(badges["pages.nb-members"]).to.equal(undefined);
    expect(badges["pages.nb-toned"]).to.equal(undefined);
  });

  it("counts only for the pages the caller can open", async () => {
    const badges = await badgesFor(["pages.nb-invites"]);

    expect(badges["pages.nb-members"]).to.equal(undefined);
  });

  it("serves no badge outside a request", async () => {
    const badges = await badgesFor(ALL_PAGES, null);

    expect(badges["pages.nb-members"]).to.equal(undefined);
  });
});
