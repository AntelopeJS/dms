import { expect } from "chai";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  readLayerFile,
} from "./helpers/design-harness";
import { migrate, reasonOf, STYLESHEET } from "./helpers/theme-migration";

const RADIUS = "  --ui-radius: 1rem;\n";

async function expectLeft(declaration: string, reason: string): Promise<void> {
  const [name = ""] = declaration.split(":");
  const report = await migrate(`:root {\n${RADIUS}  ${declaration};\n}\n`);
  expect(
    report.moved.map(({ what }) => what),
    declaration,
  ).to.deep.equal([":root { --ui-radius }"]);
  expect(
    reasonOf(report, `:root { ${name.replaceAll("\\", "")} }`),
    declaration,
  ).to.include(reason);
  expect(readLayerFile(STYLESHEET), declaration).to.equal(
    `:root {\n  ${declaration};\n}\n`,
  );
}

describe("migrating a theme layer: a name no token can have; a migration that splits any name at its dash renames the variable or refuses every move", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("keeps a variable whose name has an escaped dot, a letter outside ASCII or nothing after its dash, and moves the others", async () => {
    for (const declaration of [
      "--spacing-0\\.5: 2px",
      "--größe: 2px",
      "--panel-: 2px",
    ]) {
      await expectLeft(declaration, "no token can have its name");
    }
  });
});
