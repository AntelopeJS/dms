import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import { internal as pageImplInternal } from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as realtimeImpl from "../../../../implementations/dms/realtime";
import {
  Category,
  GetPageLayoutBySlug,
  type MenuOptions,
  PageController,
  PageMetadata,
  internal as pageInterfaceInternal,
  pagesCategory,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import { internal as realtimeInterface } from "@antelopejs/interface-dms/realtime";
import { captureWarnings } from "../../../helpers/logging";

async function registerAndCollectWarnings(
  id: string,
  options: Partial<MenuOptions>,
): Promise<string[]> {
  class Page extends PageController(id, {
    displayName: "Description check",
    category: pagesCategory,
    ...options,
  }) {}
  const meta = GetMetadata(Page, PageMetadata);
  const { messages, restore } = captureWarnings();
  try {
    await meta.Register();
  } finally {
    restore();
  }
  if (!meta.pageInfo) throw new Error("pageInfo not initialized");
  expect(GetPageLayoutBySlug(meta.pageInfo.fullSlug)).to.not.equal(undefined);
  pageInterfaceInternal.RegisterPage.unregister(meta.pageInfo);
  return messages.filter((message) => message.includes("has no description"));
}

describe("[unit] interfaces/dms/page — a listed page without a description is warned about", () => {
  before(() => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(pageInterfaceInternal, pageImplInternal);
    ImplementInterface(realtimeInterface, realtimeImpl.internal);
  });

  it("warns once, naming the page, and still registers it", async () => {
    const warnings = await registerAndCollectWarnings(
      "description-missing",
      {},
    );
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.contain('Page "pages.description-missing"');
  });

  it("warns for a blank description, which says nothing about the page", async () => {
    const warnings = await registerAndCollectWarnings("description-blank", {
      description: "  ",
    });
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.contain('Page "pages.description-blank"');
  });

  it("stays quiet for a page that has a description", async () => {
    const warnings = await registerAndCollectWarnings("description-given", {
      description: "Orders waiting to ship",
    });
    expect(warnings).to.deep.equal([]);
  });

  it("stays quiet for a hidden page, which no menu lists", async () => {
    const warnings = await registerAndCollectWarnings("description-hidden", {
      hidden: true,
    });
    expect(warnings).to.deep.equal([]);
  });

  it("stays quiet for a page under a hidden category", async () => {
    const hiddenCategory = Category("description-hidden-category", {
      displayName: "Hidden category",
      category: pagesCategory,
      hidden: true,
    });
    const warnings = await registerAndCollectWarnings(
      "description-under-hidden",
      { category: hiddenCategory },
    );
    expect(warnings).to.deep.equal([]);
  });
});
