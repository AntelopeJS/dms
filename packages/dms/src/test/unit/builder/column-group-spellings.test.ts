import { expect } from "chai";
import {
  ConfigureColumnGroups,
  CreateResource,
  GetResourceStructure,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const DATA_API_FILE = "ticket/data-api.ts";
const OP_TIMEOUT = 60_000;

let app: Fixture;
let emitted = "";

/** Writes the group's id as a constant, declared above the controller. */
function writeConstantId(): void {
  app.write(
    DATA_API_FILE,
    emitted
      .replace(/\n@/, '\nconst DATES = "dates";\n\n@')
      .replace('@ColumnGroup("dates"', "@ColumnGroup(DATES"),
  );
}

/** Imports the decorator under another name. */
function writeAlias(): void {
  app.write(
    DATA_API_FILE,
    emitted
      .replace(/\bColumnGroup\b/, "ColumnGroup as Group")
      .replace("@ColumnGroup(", "@Group("),
  );
}

async function groups() {
  return expectOk(await GetResourceStructure("ticket"), "GetResourceStructure")
    .columnGroups;
}

function decorators(): string[] {
  return app.read(DATA_API_FILE).match(/^@(?:Column)?Group\(.*$/gm) ?? [];
}

describe("a column group whose id is a constant, or whose decorator is imported under another name, is the group of that id: missed, a replacement adds a second decorator that the first one overrides, and a removal answers `ok` and removes nothing", () => {
  before(async function () {
    this.timeout(120_000);
    app = createFixture({ compilerOptions: { noUnusedLocals: true } });
    expectOk(
      await CreateResource({
        name: "ticket",
        fields: [{ name: "title", dataType: { $dataType: "string" } }],
      }),
      "CreateResource",
    );
    expectOk(
      await ConfigureColumnGroups("ticket", { dates: { label: "Dates" } }),
      "ConfigureColumnGroups",
    );
    emitted = app.read(DATA_API_FILE);
  });

  after(() => destroyFixture());

  for (const [spelling, write, kept] of [
    ["a constant id", writeConstantId, "@ColumnGroup(DATES, "],
    ["an aliased decorator", writeAlias, '@Group("dates", '],
  ] as const) {
    it(`reads and replaces the group in place, with ${spelling}`, async function () {
      this.timeout(OP_TIMEOUT);
      write();
      expect(await groups()).to.deep.equal({ dates: { label: "Dates" } });

      expectOk(
        await ConfigureColumnGroups("ticket", { dates: { label: "When" } }),
        "replace",
      );

      expect(decorators()).to.deep.equal([`${kept}{ label: "When" })`]);
      expect(await groups()).to.deep.equal({ dates: { label: "When" } });
    });

    it(`removes the group and what only it used, with ${spelling}`, async function () {
      this.timeout(OP_TIMEOUT);
      write();

      expectOk(
        await ConfigureColumnGroups("ticket", { dates: null }),
        "remove",
      );

      expect(app.read(DATA_API_FILE)).to.not.match(/ColumnGroup|Group\(|DATES/);
    });
  }
});
