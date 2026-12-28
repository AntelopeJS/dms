import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  AddBlock,
  ConfigurePage,
  DeletePage,
  ListPages,
} from "../../../implementations/dms-builder";
import { captureWarnings } from "../../helpers/logging";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const OP_TIMEOUT = 60_000;

const SOURCE = `import { Placeholder } from "@antelopejs/interface-dms/base";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import {
  Category,
  PageController,
  pagesCategory,
  RegisterPage,
} from "@antelopejs/interface-dms/page";

const PAGE_ID = "tasks";
const computedId = () => "computed";

export const boardCategory = Category("board", {
  displayName: "Board",
  category: pagesCategory,
});

@RegisterPage()
export class NamedByConstant extends PageController(
  PAGE_ID,
  {
    displayName: "Tasks",
    urlSlug: \`\${PAGE_ID}/:status\`,
    category: boardCategory,
  },
  DefaultLayout({ fullWidth: true }),
) {
  static placeholder = Placeholder({ label: "Tasks" });
}

@RegisterPage()
export class NamedByCall extends PageController(
  computedId(),
  { displayName: "Computed", category: boardCategory },
  DefaultLayout({ fullWidth: true }),
) {
  static placeholder = Placeholder({ label: "Computed" });
}
`;

let app: Fixture;

describe("a page whose id is a constant: listed under it, and one the builder cannot read is named in a warning", () => {
  before(function () {
    this.timeout(120_000);
    app = createFixture();
    fs.mkdirSync(path.join(app.root, "src", "board"));
    app.write("board/page.ts", SOURCE);
    app.write("index.ts", 'import "./board/page";\n\nexport {};\n');
  });

  after(() => destroyFixture());

  it("lists the page named by a constant under that constant's value, and warns once, naming the page, for one whose id is computed (fails when only a string literal names a page, or a skipped page is dropped without a word)", async function () {
    this.timeout(OP_TIMEOUT);
    const warned = captureWarnings();
    let pages: Awaited<ReturnType<typeof ListPages>>;
    try {
      pages = await ListPages();
      await ListPages();
    } finally {
      warned.restore();
    }

    expect(pages.map((page) => page.ref)).to.include("/board/tasks/:status");
    expect(pages.map((page) => page.id)).to.not.include("computed");
    expect(
      warned.messages.filter((message) => message.includes("#NamedByCall")),
    ).to.have.length(1);
    expect(
      warned.messages.filter((message) => message.includes("#NamedByConstant")),
    ).to.deep.equal([]);
  });

  it("adds a block to that page, sets its title and deletes it (fails when a write looks for a string literal and answers not_found)", async function () {
    this.timeout(OP_TIMEOUT);
    const page = "/board/tasks/:status";
    expectOk(
      await AddBlock({
        page,
        name: "added",
        type: "Placeholder",
        config: { label: "Added" },
      }),
      "AddBlock",
    );
    expectOk(
      await ConfigurePage(page, { displayName: "All tasks" }),
      "ConfigurePage",
    );
    const written = app.read("board/page.ts");
    expect(written).to.include(
      'static added = Placeholder({ label: "Added" })',
    );
    expect(written).to.include('displayName: "All tasks"');

    expectOk(await DeletePage(page), "DeletePage");
    expect(app.read("board/page.ts")).to.not.include("NamedByConstant");
  });
});
