import fs from "node:fs";
import { expect } from "chai";
import {
  createDesignFixture,
  destroyDesignFixture,
  layerPath,
  OP_TIMEOUT,
  readLayerFile,
} from "./helpers/design-harness";
import { compiledDesign } from "./helpers/theme-migration-oracle";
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

describe("migrating a theme layer: an emptied stylesheet something else names; a migration that looks at the entry's import alone deletes it", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("leaves an empty file and its import when another stylesheet imports it, by a string or a url()", async () => {
    for (const source of ['"./theme.css"', "url(./theme.css) screen"]) {
      const entry = `import "./app/assets/css/other.css";\n${ENTRY}`;
      await migrate(BRAND, {
        "dms.frontend.ts": entry,
        "app/assets/css/other.css": `@import ${source};\n.keep { color: red; }\n`,
      });
      expect(readLayerFile(STYLESHEET), source).to.equal("");
      expect(readLayerFile("dms.frontend.ts"), source).to.equal(entry);
    }
    expect(compiledDesign().resolved.light["--color-brand-500"]).to.equal(
      "#10b981",
    );
  });

  it("leaves an empty file and its import when the entry reads what it exports", async () => {
    const entry = `import styles from "./app/assets/css/theme.module.css";\n\nexport default { setup() { console.log(styles); } };\n`;
    await migrate("", {
      "dms.frontend.ts": entry,
      "app/assets/css/theme.module.css": BRAND,
    });
    expect(
      fs.existsSync(layerPath("app/assets/css/theme.module.css")),
    ).to.equal(true);
    expect(readLayerFile("dms.frontend.ts")).to.equal(entry);
  });
});
