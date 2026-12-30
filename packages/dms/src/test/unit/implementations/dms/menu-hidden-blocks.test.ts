import { expect } from "chai";
import {
  buildPagePayload,
  resolvePermissionPreviewAccess,
} from "../../../../implementations/dms/page";
import { ComponentBuilder } from "@antelopejs/interface-dms/component";
import { withPermissionAncestors } from "@antelopejs/interface-dms/internal/permission-ids";
import { PageController, pagesCategory } from "@antelopejs/interface-dms/page";
import {
  implementPageInterfaces,
  registerDecoratedPage,
  stubPageAccessModels,
} from "../../../helpers/page-access";
import { pagesLevelFor } from "../../../helpers/page-layout";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "mhb-tenant";
const MEMBER = userFixture({ _id: "mhb-member" });
const OWNER = userFixture({ _id: "mhb-owner", owner: true });
const BLOCKS_PAGE = "pages.mhb-blocks";
const NESTED_PAGE = `${BLOCKS_PAGE}.mhb-nested`;
const BARE_PAGE = "pages.mhb-bare";

function block(tag: string) {
  return new ComponentBuilder<{ tag: string }>("mhb-block").options({ tag });
}

class BlocksPage extends PageController("mhb-blocks", {
  displayName: "Members",
  category: pagesCategory,
}) {
  static table = block("table");
  static quota = block("quota");
}

class NestedPage extends PageController("mhb-nested", {
  displayName: "Invitations",
  category: BlocksPage,
}) {
  static list = block("list");
}

class BarePage extends PageController("mhb-bare", {
  displayName: "Welcome",
  category: pagesCategory,
}) {}

function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function previewHiddenEntries(permissions: string[]): Promise<string[]> {
  const { memberModel, roleModel } = stubPageAccessModels([]);
  const access = await resolvePermissionPreviewAccess({
    user: OWNER,
    memberModel,
    roleModel,
    tenantId: TENANT,
    previewPermissions: new Set(withPermissionAncestors(permissions)),
  });
  return access.hiddenEntries;
}

describe("[unit] implementations/dms/page — a page whose every block is hidden", () => {
  const cleanups: Array<() => void> = [];

  before(async () => {
    implementPageInterfaces();
    cleanups.push(registerDecoratedPage(BlocksPage));
    await settle();
    cleanups.push(
      registerDecoratedPage(NestedPage),
      registerDecoratedPage(BarePage),
    );
    await settle();
  });

  after(() => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  });

  it("is left out of the menu, its name kept", async () => {
    const pages = await pagesLevelFor(MEMBER, TENANT, [BLOCKS_PAGE]);

    expect(pages["mhb-blocks"]?.hasAccess).to.equal(false);
    expect(pages["mhb-blocks"]?.displayName).to.equal("Members");
  });

  it("stays in the menu while one block is visible", async () => {
    const pages = await pagesLevelFor(MEMBER, TENANT, [`${BLOCKS_PAGE}.quota`]);

    expect(pages["mhb-blocks"]?.hasAccess).to.equal(true);
  });

  it("keeps the entry of a page nested under it that the member can open", async () => {
    const pages = await pagesLevelFor(MEMBER, TENANT, [`${NESTED_PAGE}.list`]);
    const page = pages["mhb-blocks"];

    expect(page?.hasAccess).to.equal(false);
    expect(page?.children["mhb-nested"]?.hasAccess).to.equal(true);
  });

  it("never leaves out a page that declares no block", async () => {
    const pages = await pagesLevelFor(MEMBER, TENANT, [BARE_PAGE]);

    expect(pages["mhb-bare"]?.hasAccess).to.equal(true);
  });

  it("still opens by its URL, on the nothing-to-show state", async () => {
    const { memberModel, roleModel } = stubPageAccessModels([BLOCKS_PAGE]);
    const payload = await buildPagePayload(
      "/mhb-blocks",
      MEMBER,
      memberModel,
      roleModel,
      TENANT,
      false,
    );

    expect(payload.route.hasAccess).to.equal(true);
  });

  it("matches what the role preview locks", async () => {
    expect(await previewHiddenEntries([BLOCKS_PAGE])).to.include(BLOCKS_PAGE);
    expect(await previewHiddenEntries([`${BLOCKS_PAGE}.quota`])).to.not.include(
      BLOCKS_PAGE,
    );
  });
});
