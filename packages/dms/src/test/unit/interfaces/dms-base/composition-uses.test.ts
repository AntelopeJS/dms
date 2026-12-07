import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import * as compositionInterface from "@antelopejs/interface-dms/base/internal/composition-definitions";
import * as pageInterface from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import * as compositionImpl from "../../../../implementations/dms-base/composition";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import {
  Composition,
  type CompositionOptions,
  CompositionSchema,
} from "@antelopejs/interface-dms/base/composition";
import {
  GetPageLayoutBySlug,
  PageController,
  PageMetadata,
  pagesCategory,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import { assert, expect } from "chai";
import { stubPageAccessModels } from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";
import { recordProjectPath } from "../../../../config";

const PAGE_ID = "composition-uses";
const BANNER = "uses-banner";

const filtered: CompositionOptions[] = [];

class UsesPage extends PageController(PAGE_ID, {
  displayName: "Named compositions",
  category: pagesCategory,
}) {
  static loyalty = Composition({ uses: BANNER });
  static club = Composition({ uses: BANNER, props: { title: "Club members" } });
  static missing = Composition({ uses: "no-such-banner" });
  static filtered = Composition({ uses: BANNER }).onFilter(
    (_permissions, options) => {
      filtered.push(options);
      return options;
    },
  );
}

function bannerOf(label: string) {
  return {
    props: { title: { default: "Loyalty programme" } },
    tree: {
      component: "DmsCardPanel",
      props: { title: "$props.title" },
      children: [{ component: "DmsStatusPill", props: { label } }],
    },
  };
}

function drawnOf(label: string, title: string) {
  return {
    tree: {
      component: "DmsCardPanel",
      props: { title },
      children: [{ component: "DmsStatusPill", props: { label } }],
    },
  };
}

describe("[unit] a Composition that uses a named composition on a page", () => {
  let projectRoot: string;

  async function writeBanner(label: string): Promise<void> {
    const directory = join(projectRoot, "design", "components");
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, `${BANNER}.json`),
      JSON.stringify(bannerOf(label)),
    );
  }

  async function sentOptions(): Promise<
    Record<string, CompositionOptions | undefined>
  > {
    const slug = GetMetadata(UsesPage, PageMetadata).pageInfo?.fullSlug ?? "";
    const handler = GetPageLayoutBySlug(slug);
    assert.isDefined(handler, `no layout handler registered for ${slug}`);
    const permissions = ["loyalty", "club", "missing", "filtered"].map(
      (field) => `pages.${PAGE_ID}.${field}`,
    );
    const layout = await handler({
      user: userFixture({ _id: "uses-user" }),
      ...stubPageAccessModels([`pages.${PAGE_ID}`, ...permissions]),
      tenantId: "uses-tenant",
    });
    return Object.fromEntries(
      Object.entries(layout.components).map(([field, component]) => [
        field,
        CompositionSchema.parse(component.options),
      ]),
    );
  }

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    ImplementInterface(compositionInterface, compositionImpl);
    RegisterPage()(UsesPage);
    await new Promise((resolve) => setImmediate(resolve));
    projectRoot = await mkdtemp(join(tmpdir(), "dms-composition-uses-"));
    recordProjectPath(projectRoot);
  });

  after(async () => {
    const { pageInfo } = GetMetadata(UsesPage, PageMetadata);
    if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
    recordProjectPath(undefined);
    await rm(projectRoot, { recursive: true, force: true });
  });

  it("sends each instance the tree its definition draws now, with its own props, and both follow an edit of the file (fails when the page sends the name, or a tree read once at start)", async () => {
    await writeBanner("Gold");
    const before = await sentOptions();
    await writeBanner("Platinum");
    const after = await sentOptions();

    expect([before.loyalty, before.club]).to.deep.equal([
      drawnOf("Gold", "Loyalty programme"),
      drawnOf("Gold", "Club members"),
    ]);
    expect([after.loyalty, after.club]).to.deep.equal([
      drawnOf("Platinum", "Loyalty programme"),
      drawnOf("Platinum", "Club members"),
    ]);
  });

  it("runs a filter the page adds after the definition is drawn, on the drawn tree (fails when the page's filter replaces the one that draws the definition)", async () => {
    await writeBanner("Gold");
    filtered.length = 0;
    const sent = await sentOptions();

    expect(sent.filtered).to.deep.equal(drawnOf("Gold", "Loyalty programme"));
    expect(filtered).to.deep.equal([drawnOf("Gold", "Loyalty programme")]);
  });

  it("sends the name alone for a definition that is missing, which the dashboard draws as an issue (fails when it sends a tree or nothing)", async () => {
    expect((await sentOptions()).missing).to.deep.equal({
      uses: "no-such-banner",
    });
  });
});
