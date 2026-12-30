import { ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import {
  buildPagePayload,
  internal as pageImplInternal,
  buildSiteLayoutPayload,
} from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../../../implementations/dms/tenant-access";
import {
  PageController,
  internal as pageInterfaceInternal,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import type { User } from "@antelopejs/interface-dms/auth/db";
import {
  registerTestPage,
  stubPageAccessModels,
} from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "redaction-tenant";
const SECRET_SLUG = "/redaction-secret";
const SECRET_FULL_ID = "pages.redaction-secret";
const SECRET_NAME = "Quarterly layoffs";
const SECRET_DESCRIPTION = "Who goes and when";
const PUBLIC_SLUG = "/redaction-public";
const DYNAMIC_SLUG = "/redaction-dynamic/:id/view";
const DYNAMIC_PATH = "/redaction-dynamic/record-1/view";
const DYNAMIC_FULL_ID = "pages.redaction-dynamic";

interface PageAccessScenario {
  name: string;
  user: User | undefined;
  permissions: string[];
  hasAccess: boolean;
}

const PAGE_ACCESS_SCENARIOS: PageAccessScenario[] = [
  { name: "anonymous", user: undefined, permissions: [], hasAccess: false },
  {
    name: "denied role",
    user: userFixture({ _id: "redaction-member" }),
    permissions: [],
    hasAccess: false,
  },
  {
    name: "authorized role",
    user: userFixture({ _id: "redaction-member" }),
    permissions: [SECRET_FULL_ID, DYNAMIC_FULL_ID],
    hasAccess: true,
  },
];

async function pageEntry(grantedPermissions: string[]) {
  const { memberModel, roleModel } = stubPageAccessModels(grantedPermissions);
  const payload = await buildSiteLayoutPayload(
    userFixture({ _id: "redaction-member" }),
    memberModel,
    roleModel,
    TENANT,
  );
  return payload.siteLayout.pages[SECRET_SLUG];
}

const cleanups: Array<() => void> = [];

async function registerSecretAndDynamicPages() {
  ImplementInterface(permissionsInterface, permissionsImpl);
  ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
  ImplementInterface(tenantAccessInterface, tenantAccessImpl);
  ImplementInterface(pageInterfaceInternal, pageImplInternal);

  cleanups.push(
    await registerTestPage(
      PageController("redaction-secret", {
        displayName: SECRET_NAME,
        description: SECRET_DESCRIPTION,
        icon: "i-ph-eye-slash",
        category: pagesCategory,
      }),
    ),
  );
  cleanups.push(
    await registerTestPage(
      PageController("redaction-dynamic", {
        displayName: "Dynamic fixture",
        category: pagesCategory,
        urlSlug: "redaction-dynamic/:id/view",
      }),
    ),
  );
}

async function registerPublicPage() {
  cleanups.push(
    await registerTestPage(
      PageController("redaction-public", {
        displayName: "Public fixture",
        category: pagesCategory,
        publicAccess: true,
      }),
    ),
  );
}

function runCleanups() {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
}

describe("[unit] implementations/dms/page — inaccessible surfaces are redacted", () => {
  before(registerSecretAndDynamicPages);

  before(registerPublicPage);

  after(runCleanups);

  it("keeps what the caller may reach untouched", async () => {
    const entry = await pageEntry([SECRET_FULL_ID]);

    expect(entry?.hasAccess).to.equal(true);
    expect(entry?.displayName).to.equal(SECRET_NAME);
    expect(entry?.description).to.equal(SECRET_DESCRIPTION);
  });

  it("combines resolved route, shared data and page layout", async () => {
    const { memberModel, roleModel } = stubPageAccessModels([SECRET_FULL_ID]);
    const payload = await buildPagePayload(
      SECRET_SLUG,
      userFixture({ _id: "redaction-member" }),
      memberModel,
      roleModel,
      TENANT,
      true,
    );

    expect(payload.route.fullSlug).to.equal(SECRET_SLUG);
    expect(payload.route.hasAccess).to.equal(true);
    expect(payload.shared?.siteLayout.pages[SECRET_SLUG]).to.deep.equal(
      payload.route,
    );
    expect(payload.layout).to.be.an("object");
  });

  it("omits shared navigation data from lightweight page responses", async () => {
    const { memberModel, roleModel } = stubPageAccessModels([SECRET_FULL_ID]);
    const payload = await buildPagePayload(
      SECRET_SLUG,
      userFixture({ _id: "redaction-member" }),
      memberModel,
      roleModel,
      TENANT,
      false,
    );

    expect(payload.route.hasAccess).to.equal(true);
    expect(payload.shared).to.equal(undefined);
    expect(payload.layout).to.be.an("object");
  });

  for (const scenario of PAGE_ACCESS_SCENARIOS) {
    for (const path of [
      SECRET_SLUG,
      `${SECRET_SLUG}/`,
      DYNAMIC_PATH,
      `${DYNAMIC_PATH}/`,
    ]) {
      it(`preserves lightweight access and redaction for ${scenario.name} at ${path}`, async () => {
        const { memberModel, roleModel } = stubPageAccessModels(
          scenario.permissions,
        );
        const [full, lightweight] = await Promise.all(
          [true, false].map((includeShared) =>
            buildPagePayload(
              path,
              scenario.user,
              memberModel,
              roleModel,
              TENANT,
              includeShared,
            ),
          ),
        );

        expect(lightweight.route.hasAccess).to.equal(scenario.hasAccess);
        expect(lightweight.route).to.deep.equal(full.route);
        expect(lightweight.layout).to.deep.equal(full.layout);
        expect(lightweight).not.to.have.property("shared");
        if (scenario.hasAccess) return;
        expect(lightweight.route.displayName).to.equal("");
        expect(lightweight.route.description).to.equal(undefined);
        expect(lightweight.route.icon).to.equal(undefined);
        expect(lightweight.route.permission).to.equal(undefined);
      });
    }
  }
});

describe("[unit] implementations/dms/page — inaccessible surfaces are redacted, dynamic paths and visitors", () => {
  before(registerSecretAndDynamicPages);

  before(registerPublicPage);

  after(runCleanups);

  it("resolves a concrete dynamic path against its registered pattern", async () => {
    const { memberModel, roleModel } = stubPageAccessModels([DYNAMIC_FULL_ID]);
    const payload = await buildPagePayload(
      DYNAMIC_PATH,
      userFixture({ _id: "redaction-member" }),
      memberModel,
      roleModel,
      TENANT,
      true,
    );

    expect(payload.route.fullSlug).to.equal(DYNAMIC_SLUG);
    expect(payload.route.hasAccess).to.equal(true);
    expect(payload.layout).to.be.an("object");
  });

  it("strips name, description and icon of what it may not", async () => {
    const entry = await pageEntry([]);

    expect(entry?.hasAccess).to.equal(false);
    expect(entry?.displayName).to.equal("");
    expect(entry?.description).to.equal(undefined);
    expect(entry?.icon).to.equal(undefined);
  });

  it("keeps the structural fields so routing still works", async () => {
    const entry = await pageEntry([]);

    expect(entry?.fullId).to.equal(SECRET_FULL_ID);
    expect(entry?.fullSlug).to.equal(SECRET_SLUG);
  });

  it("redacts the navigation tree the same way", async () => {
    const { memberModel, roleModel } = stubPageAccessModels([]);
    const payload = await buildSiteLayoutPayload(
      userFixture({ _id: "redaction-member" }),
      memberModel,
      roleModel,
      TENANT,
    );
    const node =
      payload.siteLayoutTree.children.pages?.children["redaction-secret"];

    expect(node?.hasAccess).to.equal(false);
    expect(node?.displayName).to.equal("");
    expect(node?.description).to.equal(undefined);
  });

  describe("for a visitor who is not signed in", () => {
    async function anonymousLayout() {
      const { memberModel, roleModel } = stubPageAccessModels([]);
      return buildSiteLayoutPayload(undefined, memberModel, roleModel, TENANT);
    }

    it("lists the public pages and none of the others", async () => {
      const { siteLayout } = await anonymousLayout();

      expect(siteLayout.pages[PUBLIC_SLUG]?.hasAccess).to.equal(true);
      expect(Object.keys(siteLayout.pages)).not.to.include(SECRET_SLUG);
      expect(
        Object.values(siteLayout.pages).every((page) => page.hasAccess),
      ).to.equal(true);
    });

    it("leaves the entries it cannot open out of the tree and the modules", async () => {
      const { siteLayoutTree, modules } = await anonymousLayout();

      expect(siteLayoutTree.children.pages?.children).not.to.have.property(
        "redaction-secret",
      );
      expect(siteLayoutTree.childrenOrders).to.deep.equal(
        Object.keys(siteLayoutTree.children),
      );
      expect(
        Object.values(modules).some((module) => !module.hasAccess),
      ).to.equal(false);
    });

    it("still answers the visited private page with its redacted route", async () => {
      const { memberModel, roleModel } = stubPageAccessModels([]);
      const payload = await buildPagePayload(
        SECRET_SLUG,
        undefined,
        memberModel,
        roleModel,
        TENANT,
        true,
      );

      expect(payload.route.fullSlug).to.equal(SECRET_SLUG);
      expect(payload.route.hasAccess).to.equal(false);
      expect(payload.route.displayName).to.equal("");
      expect(payload.shared?.siteLayout.pages).not.to.have.property(
        SECRET_SLUG,
      );
    });
  });
});
