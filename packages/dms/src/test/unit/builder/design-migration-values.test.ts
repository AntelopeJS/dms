import { expect } from "chai";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";
import { compiledDesign } from "./helpers/theme-migration-oracle";
import { migrate } from "./helpers/theme-migration";

describe("migrating a theme layer: a zero without a unit; a reader that takes it for a length writes 0px, which opacity and flex-grow refuse", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("moves it as the number 0", async () => {
    await migrate(":root {\n  --hint-opacity: 0;\n}\n");
    const { resolved } = compiledDesign();
    expect(resolved.light["--hint-opacity"]).to.equal("0");
    expect(resolved.dark["--hint-opacity"]).to.equal("0");
  });

  it("moves it as a length when the variable holds a length in the other mode", async () => {
    await migrate(
      ":root {\n  --panel-gap: 0;\n}\n.dark {\n  --panel-gap: 4px;\n}\n",
    );
    const { resolved } = compiledDesign();
    expect(resolved.light["--panel-gap"]).to.equal("0px");
    expect(resolved.dark["--panel-gap"]).to.equal("4px");
  });
});
