import { resolveCategoryInfo } from "@antelopejs/interface-dms/page/internal/category-resolution";
import * as Roots from "@antelopejs/interface-dms/page/roots";
import { expect } from "chai";
import {
  ListCategories,
  ListPages,
} from "../../../implementations/dms-builder";
import { createFixture, destroyFixture, type Fixture } from "./harness";

const OP_TIMEOUT = 60_000;

const { RegisterModule: _registerModule, ...CATEGORIES } = Roots;

const EXPORTED = Object.entries(CATEGORIES).map(([name, exported]) => {
  const info = resolveCategoryInfo(exported);
  return {
    name,
    fullId: info?.fullId,
    fullSlug: info?.fullSlug,
    parent: resolveCategoryInfo(info?.category)?.fullId,
  };
});

const SOURCE = `import {
  PageController,
  RegisterPage,
${EXPORTED.map(({ name }) => `  ${name},`).join("\n")}
} from "@antelopejs/interface-dms/page";
${EXPORTED.map(
  ({ name }) => `
@RegisterPage()
export class ${name}Page extends PageController("${name}-page", {
  displayName: "Page",
  category: ${name},
}) {}
`,
).join("")}`;

let app: Fixture;

describe("pages filed under the categories the DMS page interface exports: the builder lists each where the running DMS registers it", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    app = createFixture();
    app.write("pages.ts", SOURCE);
    app.write("index.ts", 'import "./pages";\n\nexport {};\n');
  });

  after(() => destroyFixture());

  for (const { name, fullId, fullSlug, parent } of EXPORTED) {
    it(`lists a page of ${name} under ${fullId}, and ${fullId} under its own parent (fails when the scan knows only some of the exported categories, or drops the parent of one)`, async () => {
      const page = (await ListPages()).find(({ id }) => id === `${name}-page`);
      expect(page).to.include({
        category: fullId,
        ref: `${fullSlug === "/" ? "" : fullSlug}/${name}-page`,
      });
      const categories = await ListCategories();
      const listed = categories.find(({ ref }) => ref === fullId);
      expect(listed).to.include({ parent });
      if (parent !== undefined) {
        expect(categories.map(({ ref }) => ref)).to.include(parent);
      }
    });
  }
});
