import { expect } from "chai";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  readLayerFile,
} from "./helpers/design-harness";
import { ENTRY, migrate, STYLESHEET } from "./helpers/theme-migration";

const BRAND = ":root {\n  --color-brand-500: #10b981;\n}\n";

describe("migrating a theme layer: the comment above a rule that moves; a search for the last /* leaves the comment open over the rules below", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("removes a comment that holds /* whole, and keeps every rule around it", async () => {
    await migrate(
      `.first { color: blue; }\n\n/* palette for assets/*.svg */\n${BRAND}\n.keep { color: red; }\n/* end */\n.last { color: green; }\n`,
    );
    expect(readLayerFile(STYLESHEET)).to.equal(
      ".first { color: blue; }\n\n.keep { color: red; }\n/* end */\n.last { color: green; }\n",
    );
  });

  it("keeps the stylesheet and its import when a rule follows such a comment", async () => {
    await migrate(
      `/* palette for assets/*.svg */\n${BRAND}\n.keep { color: red; }\n`,
    );
    expect(readLayerFile(STYLESHEET)).to.equal(".keep { color: red; }\n");
    expect(readLayerFile("dms.frontend.ts")).to.equal(ENTRY);
  });
});
