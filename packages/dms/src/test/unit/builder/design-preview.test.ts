import { expect } from "chai";
import type { DesignUpdate } from "@antelopejs/interface-dms-builder";
import { GetDesign, UpdateDesign } from "../../../implementations/dms-builder";
import { previewDesign } from "../../../implementations/dms-builder/engine/design-preview";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  writeDesignFile,
} from "./helpers/design-harness";

const INTER_FILES = [
  "latin-ext-wght-italic.woff2",
  "latin-ext-wght-normal.woff2",
  "latin-wght-italic.woff2",
  "latin-wght-normal.woff2",
  "OFL.txt",
];

async function expectPreviewToMatch(update: DesignUpdate): Promise<void> {
  const previewed = expectOk(await previewDesign(update), "previewDesign");
  expectOk(await UpdateDesign(update), "UpdateDesign");
  const stored = expectOk(await GetDesign(), "GetDesign");
  expect(previewed.document).to.deep.equal(
    stored.editable ? stored.document : undefined,
  );
  expect(previewed.values).to.deep.equal(stored.compiled.values);
}

describe("the preview of a design update; a preview that patches the document alone differs from what the write stores", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("follows a hosted font named alone with the fallbacks the write gives it", async () => {
    for (const name of INTER_FILES) {
      writeDesignFile(`fonts/inter-5.3.0-${name}`, "wOF2");
    }
    await expectPreviewToMatch({
      action: "Set the font",
      tokens: {
        base: { font: { sans: { $type: "fontFamily", $value: ["Inter"] } } },
      },
    });
  });

  it("takes a logo slot whose files are cleared, as the write does", async () => {
    await expectPreviewToMatch({
      action: "Clear the logo",
      theme: { brand: { logo: { default: { light: null, dark: null } } } },
    });
  });
});
