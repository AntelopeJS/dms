import { expect } from "chai";
import { UpdateDesign } from "../../../implementations/dms-builder";
import {
  createDesignSystem,
  DEFAULT_DESIGN_SYSTEM,
  designSystemNameSchema,
} from "../../../implementations/dms-builder/engine";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
  writeDesignFile,
} from "./helpers/design-harness";
import { SVG_LOGO } from "./helpers/design-logos-harness";
import { createMockup, projectFile } from "./helpers/design-systems-harness";

describe("a design system made from another; a copy of the files at the top of brand/ alone loses a logo in a folder", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("holds the logo of a folder of brand/, so an update of its logos goes through", async () => {
    writeDesignFile("brand/icons/logo.svg", SVG_LOGO);
    expectOk(
      await UpdateDesign({
        action: "Set the logo",
        theme: {
          brand: { logo: { default: { light: "brand/icons/logo.svg" } } },
        },
      }),
      "UpdateDesign",
    );
    expectOk(
      createDesignSystem(
        designSystemNameSchema.parse("copy"),
        DEFAULT_DESIGN_SYSTEM,
      ),
      "createDesignSystem",
    );
    createMockup("shop", "copy");
    expectOk(
      await UpdateDesign(
        {
          action: "Name the logo",
          theme: { brand: { logo: { alt: "Shop" } } },
        },
        { mockup: "shop" },
      ),
      "UpdateDesign",
    );
    expect(
      projectFile(
        "design-systems",
        "copy",
        "brand",
        "icons",
        "logo.svg",
      ).toString("utf8"),
    ).to.equal(SVG_LOGO);
  });
});
