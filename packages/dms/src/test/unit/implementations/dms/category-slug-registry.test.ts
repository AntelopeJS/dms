import { ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import {
  internal as pageImplInternal,
  buildSiteLayoutPayload,
  type SiteLayoutPayload,
} from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import * as tenantAccessImpl from "../../../../implementations/dms/tenant-access";
import {
  internal as pageInterfaceInternal,
  pagesCategory,
  RegisterDynamicMenuProvider,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as tenantAccessInterface from "@antelopejs/interface-dms/tenant-access";
import { captureWarnings } from "../../../helpers/logging";
import {
  registerTestCategory,
  stubPageAccessModels,
  type TestCategory,
} from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";
import { ownValue } from "../../../../utils/own-value";

type LayoutTree = SiteLayoutPayload["siteLayoutTree"];

const TENANT = "category-slug-tenant";
const MEMBER = userFixture({ _id: "category-slug-member" });
const COLLISION_MARKER = "claims the slug";
const UNKNOWN_CATEGORY_MARKER = "targets unknown category";
const SHARED_SLUG = "/category-slug-shared";

/**
 * A section heading, the shape `urlSlug: "/"` produces: it adds no segment of
 * its own, so it shares `pagesCategory`'s slug and any number of them may sit
 * side by side.
 */
function registerTransparentSection(id: string): TestCategory {
  return registerTestCategory(id, {
    displayName: `Transparent ${id}`,
    category: pagesCategory,
    type: "label",
    urlSlug: "/",
  });
}

/** A category with a URL of its own, which therefore owns a slug. */
function registerNavigableCategory(id: string, urlSlug: string): TestCategory {
  return registerTestCategory(id, {
    displayName: `Navigable ${id}`,
    category: pagesCategory,
    urlSlug,
  });
}

function buildLayout(granted: string[]): Promise<SiteLayoutPayload> {
  const { memberModel, roleModel } = stubPageAccessModels(granted);
  return buildSiteLayoutPayload(MEMBER, memberModel, roleModel, TENANT);
}

function findTreeNode(
  tree: LayoutTree,
  fullId: string,
): LayoutTree | undefined {
  let node: LayoutTree | undefined = tree;
  for (const part of fullId.split(".")) {
    node = node?.children[part];
  }
  return node;
}

function slugCollisionWarnings(messages: string[]): string[] {
  return messages.filter((message) => message.includes(COLLISION_MARKER));
}

const cleanups: Array<() => void> = [];

async function implementInterfaces() {
  ImplementInterface(permissionsInterface, permissionsImpl);
  ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
  ImplementInterface(tenantAccessInterface, tenantAccessImpl);
  ImplementInterface(pageInterfaceInternal, pageImplInternal);
}

function runCleanups() {
  for (const cleanup of cleanups.splice(0)) {
    cleanup();
  }
}

describe("[unit] implementations/dms/page — category slug registry", () => {
  before(implementInterfaces);

  afterEach(runCleanups);

  it("marks a category sharing its parent's slug as url-transparent", () => {
    const section = registerTransparentSection("transparency-flag");
    cleanups.push(section.cleanup);
    const navigable = registerNavigableCategory(
      "navigable-flag",
      "navigable-flag",
    );
    cleanups.push(navigable.cleanup);

    expect(section.category.urlTransparent).to.equal(true);
    expect(section.category.fullSlug).to.equal(pagesCategory.fullSlug);
    expect(navigable.category.urlTransparent).to.equal(false);
  });

  it("keeps every transparent section under one parent, without warning", async () => {
    const captured = captureWarnings();
    let sections: TestCategory[] = [];
    try {
      sections = ["quiet-a", "quiet-b", "quiet-c"].map(
        registerTransparentSection,
      );
    } finally {
      captured.restore();
    }
    for (const section of sections) {
      cleanups.push(section.cleanup);
    }

    expect(slugCollisionWarnings(captured.messages)).to.have.lengthOf(0);

    const payload = await buildLayout(
      sections.map(({ category }) => category.fullId),
    );
    for (const { category } of sections) {
      expect(
        findTreeNode(payload.siteLayoutTree, category.fullId),
      ).to.not.equal(undefined);
    }
  });
});

describe("[unit] implementations/dms/page — category slug registry, unregistering and warnings", () => {
  before(implementInterfaces);

  afterEach(runCleanups);

  it("removes a transparent section from the tree when it unregisters", async () => {
    const dropped = registerTransparentSection("teardown-dropped");
    const kept = registerTransparentSection("teardown-kept");
    cleanups.push(kept.cleanup);
    const granted = [kept.category.fullId, dropped.category.fullId];

    const before = await buildLayout(granted);
    expect(
      findTreeNode(before.siteLayoutTree, dropped.category.fullId),
    ).to.not.equal(undefined);

    dropped.cleanup();

    const after = await buildLayout(granted);
    expect(
      findTreeNode(after.siteLayoutTree, dropped.category.fullId),
    ).to.equal(undefined);
    expect(
      findTreeNode(after.siteLayoutTree, kept.category.fullId),
    ).to.not.equal(undefined);
  });

  it("resolves a dynamic menu provider targeting a shadowed section", async () => {
    const first = registerTransparentSection("provider-first");
    cleanups.push(first.cleanup);
    const shadowed = registerTransparentSection("provider-shadowed");
    cleanups.push(shadowed.cleanup);

    const captured = captureWarnings();
    const dispose = RegisterDynamicMenuProvider(
      shadowed.category.fullId,
      async () => [],
    );
    try {
      await buildLayout([shadowed.category.fullId]);
    } finally {
      dispose();
      captured.restore();
    }

    const unknown = captured.messages.filter((message) =>
      message.includes(UNKNOWN_CATEGORY_MARKER),
    );
    expect(unknown).to.have.lengthOf(0);
  });

  it("still warns when two categories claim one real URL", () => {
    const captured = captureWarnings();
    const registered: TestCategory[] = [];
    try {
      registered.push(
        registerNavigableCategory("collision-first", SHARED_SLUG),
      );
      registered.push(
        registerNavigableCategory("collision-second", SHARED_SLUG),
      );
    } finally {
      captured.restore();
    }
    for (const category of registered) {
      cleanups.push(category.cleanup);
    }

    const warnings = slugCollisionWarnings(captured.messages);
    expect(warnings).to.have.lengthOf(1);
    expect(warnings[0]).to.include(registered[1].category.fullId);
    expect(warnings[0]).to.include(registered[0].category.fullId);
  });

  it("serializes every category once, keyed by full id, and names it by id", async () => {
    const section = registerTransparentSection("payload-section");
    cleanups.push(section.cleanup);
    const navigable = registerNavigableCategory(
      "payload-navigable",
      "payload-navigable",
    );
    cleanups.push(navigable.cleanup);

    const payload = await buildLayout([
      section.category.fullId,
      navigable.category.fullId,
    ]);
    const serialized = payload.siteLayout.categories;

    expect(ownValue(serialized, navigable.category.fullId)?.fullSlug).to.equal(
      navigable.category.fullSlug,
    );

    expect(
      ownValue(serialized, section.category.fullId)?.urlTransparent,
    ).to.equal(true);
    expect(
      ownValue(serialized, navigable.category.fullId)?.urlTransparent,
    ).to.not.equal(true);
    expect(ownValue(serialized, section.category.fullId)?.categoryId).to.equal(
      pagesCategory.fullId,
    );

    for (const entry of [
      ...Object.values(serialized),
      ...Object.values(payload.siteLayout.pages),
    ]) {
      expect(entry).to.not.have.property("category");
    }
    const node = findTreeNode(payload.siteLayoutTree, section.category.fullId);
    expect(node).to.not.equal(undefined);
    expect(node).to.not.have.property("category");
  });
});
