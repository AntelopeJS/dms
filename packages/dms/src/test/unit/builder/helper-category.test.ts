import { expect } from "chai";
import {
  ConfigureCategory,
  ListCategories,
  ListPages,
} from "../../../implementations/dms-builder";
import { createFixture, destroyFixture, type Fixture } from "./harness";
import { writeHandPage } from "./helpers/board-page";

const OP_TIMEOUT = 60_000;

const SECTIONS = `import { Category, RootCategory } from "@antelopejs/interface-dms/page";

export const libraryCategory = RootCategory("library", { urlSlug: "/" });

function librarySection(id: string, section: { displayName: string }) {
  return Category(id, {
    ...section,
    category: libraryCategory,
    urlSlug: "parts",
  });
}

const under = (id: string, parent: ReturnType<typeof librarySection>) =>
  Category(id, { category: parent });

export const componentsSection = librarySection("components", {
  displayName: "Components",
});

export const fieldsSection = under("fields", componentsSection);
`;

const PAGE = `import { Placeholder } from "@antelopejs/interface-dms/base";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import {
  Category,
  PageController,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import { fieldsSection } from "./sections";

export const formCategory = Category("form", { category: fieldsSection });

@RegisterPage()
export class SimplePage extends PageController(
  "simple",
  { category: formCategory },
  DefaultLayout({ fullWidth: true }),
) {
  static placeholder = Placeholder({ label: "Simple" });
}
`;

let app: Fixture;

describe("categories declared through a helper function, two levels deep: a page under them keeps every category above it", () => {
  before(function () {
    this.timeout(120_000);
    app = createFixture();
    writeHandPage(app, "library", PAGE, { "sections.ts": SECTIONS });
  });

  after(() => destroyFixture());

  it("lists the page's whole category chain, under the slugs the helper writes", async function () {
    this.timeout(OP_TIMEOUT);
    const page = (await ListPages()).find((entry) => entry.id === "simple");
    expect(page).to.include({
      ref: "/parts/fields/form/simple",
      category: "library.components.fields.form",
      section: "library",
    });
    const components = (await ListCategories()).find(
      (category) => category.ref === "library.components",
    );
    expect(components).to.include({
      parent: "library",
      displayName: "Components",
    });
  });

  it("refuses to edit a category a helper declares, leaving the helper's call as written", async function () {
    this.timeout(OP_TIMEOUT);
    const answer = await ConfigureCategory("library.components", {
      displayName: "Parts",
    });
    expect(answer).to.deep.include({ ok: false });
    expect(app.read("library/sections.ts")).to.equal(SECTIONS);
  });
});
