import { expect } from "chai";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  readLayerFile,
} from "./helpers/design-harness";
import { compiledDesign } from "./helpers/theme-migration-oracle";
import { migrate, reasonOf, STYLESHEET } from "./helpers/theme-migration";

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

describe("migrating a theme layer: --font- variables that name no font; a reader that takes each for a family quotes the keyword", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("keeps font settings and CSS-wide keywords in the layer as they are, and moves a family", async () => {
    const kept =
      ':root {\n  --font-smoothing: antialiased;\n  --font-body-feature-settings: "cv11", "ss01";\n  --font-variation-settings: normal;\n  --font-body: inherit;\n}\n';
    const report = await migrate(
      kept.replace("\n}", "\n  --font-title: Georgia, serif;\n}"),
    );
    expect(report.moved.map(({ what }) => what)).to.deep.equal([
      ":root { --font-title }",
    ]);
    expect(reasonOf(report, ":root { --font-smoothing }")).to.include(
      "no value of a token type",
    );
    expect(readLayerFile(STYLESHEET)).to.equal(kept);
  });
});
