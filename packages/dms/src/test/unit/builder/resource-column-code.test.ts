import { expect } from "chai";
import {
  ConfigureField,
  CreateResource,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const OP_TIMEOUT = 60_000;
const DATA_API_FILE = "product/data-api.ts";
const TITLE = "product#title";
const CONSTANTS = `const LABELS = { title: "Product title" };
const ORDER = { first: 3 };
const WIDTHS = { wide: 320 };
const KEYS = { main: "main-key" } as const;
const isFilterable = (): boolean => true;
`;

let app: Fixture;
let emitted = "";

/** The controller with `options` in the title's `@Column`, in place of its name. */
function writeColumn(options: string): void {
  const named = 'name: "Title"';
  expect(emitted, "the title's name").to.contain(named);
  app.write(DATA_API_FILE, CONSTANTS + emitted.replace(named, options));
}

/** The controller's code after a patch, on one line. */
async function configured(
  patch: Parameters<typeof ConfigureField>[1],
): Promise<string> {
  expectOk(await ConfigureField(TITLE, patch), "ConfigureField");
  return app.read(DATA_API_FILE).replaceAll(/\s+/g, " ");
}

describe("a `@Column` option its author wrote as code: read as missing or by its spelling, it is gone or changed after a patch of another aspect", () => {
  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateResource({
        name: "product",
        fields: [
          { name: "title", label: "Title", dataType: { $dataType: "string" } },
        ],
      }),
      "CreateResource",
    );
    emitted = app.read(DATA_API_FILE);
  });

  after(() => destroyFixture());

  it("keeps a name, an order and a filter the builder cannot evaluate", async function () {
    this.timeout(OP_TIMEOUT);
    writeColumn(
      "name: LABELS.title, order: ORDER.first, filterable: isFilterable()",
    );

    const source = await configured({ sortable: true });

    expect(source).to.contain("@Sortable()");
    expect(source).to.contain("name: LABELS.title,");
    expect(source).to.contain("order: ORDER.first");
    expect(source).to.contain("filterable: isFilterable()");
  });

  it("keeps them when the patch replaces the options it does not model", async function () {
    this.timeout(OP_TIMEOUT);
    writeColumn("name: LABELS.title");

    const source = await configured({ columnExtras: { validate: false } });

    expect(source).to.contain("name: LABELS.title,");
    expect(source).to.contain("validate: false");
  });

  it("writes the value a patch sends in place of the code", async function () {
    this.timeout(OP_TIMEOUT);
    writeColumn("name: LABELS.title, order: ORDER.first, size: WIDTHS.wide");

    const source = await configured({ label: "Sent", order: 7, size: 200 });

    expect(source).to.contain('name: "Sent"');
    expect(source).to.contain("order: 7");
    expect(source).to.contain("size: 200");
    expect(source).to.not.match(/@Column\([^)]*(?:LABELS|ORDER|WIDTHS)/);
  });

  it("keeps a computed key and the escapes of a quoted one", async function () {
    this.timeout(OP_TIMEOUT);
    writeColumn(String.raw`name: "Title", defaultValue: { [KEYS.main]: "x" }`);
    expect(await configured({ sortable: true })).to.contain(
      '{ [KEYS.main]: "x" }',
    );

    writeColumn(
      String.raw`name: "Title", defaultValue: { 'l\'eau': "x", "a\tb": "y" }`,
    );
    expect(await configured({ sortable: true })).to.contain(
      String.raw`{ "l'eau": "x", "a\tb": "y" }`,
    );
  });
});
