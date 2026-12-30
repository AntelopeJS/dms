import { expect } from "chai";
import { buildPagePayload } from "../../../../implementations/dms/page";
import { ComponentBuilder } from "@antelopejs/interface-dms/component";
import { PageController, pagesCategory } from "@antelopejs/interface-dms/page";
import {
  implementPageInterfaces,
  registerDecoratedPage,
  stubPageAccessModels,
} from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "hidden-blocks-tenant";
const MEMBER = userFixture({ _id: "hidden-blocks-member" });
const BLOCKS_PAGE_ID = "pages.hidden-blocks";
const BARE_PAGE_ID = "pages.hidden-blocks-bare";

function block(tag: string) {
  return new ComponentBuilder<{ tag: string }>("hidden-blocks-block").options({
    tag,
  });
}

class BlocksPage extends PageController("hidden-blocks", {
  displayName: "Overview",
  category: pagesCategory,
}) {
  static hero = block("hero");
  static stats = block("stats");
}

class BarePage extends PageController("hidden-blocks-bare", {
  displayName: "Welcome",
  category: pagesCategory,
}) {}

function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function servedLayout(slug: string, permissions: string[]) {
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  const payload = await buildPagePayload(
    slug,
    MEMBER,
    memberModel,
    roleModel,
    TENANT,
    false,
  );
  return payload.layout;
}

describe("[unit] interface-dms/page — a layout whose every component is hidden", () => {
  const cleanups: Array<() => void> = [];

  before(async () => {
    implementPageInterfaces();
    cleanups.push(
      registerDecoratedPage(BlocksPage),
      registerDecoratedPage(BarePage),
    );
    await settle();
  });

  after(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  it("says so when the caller may see none of the page's components", async () => {
    const layout = await servedLayout("/hidden-blocks", [BLOCKS_PAGE_ID]);

    expect(layout.components).to.deep.equal({});
    expect(layout.allComponentsHidden).to.equal(true);
  });

  it("stays silent while one component is served", async () => {
    const layout = await servedLayout("/hidden-blocks", [
      BLOCKS_PAGE_ID,
      `${BLOCKS_PAGE_ID}.stats`,
    ]);

    expect(Object.keys(layout.components)).to.deep.equal(["stats"]);
    expect(layout).to.not.have.property("allComponentsHidden");
  });

  it("stays silent on a page that declares no component", async () => {
    const layout = await servedLayout("/hidden-blocks-bare", [BARE_PAGE_ID]);

    expect(layout.components).to.deep.equal({});
    expect(layout).to.not.have.property("allComponentsHidden");
  });
});
