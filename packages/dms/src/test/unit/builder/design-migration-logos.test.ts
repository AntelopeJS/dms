import { createHash } from "node:crypto";
import { expect } from "chai";
import { UpdateDesign } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  designFileNames,
  destroyDesignFixture,
  OP_TIMEOUT,
  readDesignJson,
} from "./helpers/design-harness";
import { OTHER_PNG, PNG_LOGO, upload } from "./helpers/design-logos-harness";
import { migrate } from "./helpers/theme-migration";

const LAYER_PNG = Buffer.concat([PNG_LOGO, Buffer.from("layer")]);
const LAYER_LOGO = {
  "app/app.config.ts": `export default defineDmsAppConfig({ branding: { logo: { default: { light: "/branding/logo.png" } } } });\n`,
  "public/branding/logo.png": LAYER_PNG,
};

function named(slot: string, mode: string, bytes: Buffer): string {
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
  return `${slot}-${mode}-${hash}.png`;
}

async function putLogos(...logos: [mode: "light" | "dark", bytes: Buffer][]) {
  expectOk(
    await UpdateDesign({
      action: "Put the logos",
      uploads: logos.map(([mode, bytes]) =>
        upload("default", mode, bytes, "image/png"),
      ),
    }),
    "UpdateDesign",
  );
}

describe("migrating a theme layer: a logo over one the design holds; a patch that leaves out the dark file names a file the write deletes", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("drops the design's dark file with its name, so the next logo update goes through", async () => {
    await putLogos(["light", PNG_LOGO], ["dark", OTHER_PNG]);
    await migrate("", LAYER_LOGO);
    const light = named("default", "light", LAYER_PNG);
    expect(designFileNames("brand")).to.deep.equal([light]);
    expect(readDesignJson("theme.json")).to.deep.equal({
      brand: { logo: { default: { light: `brand/${light}` } } },
    });
    expectOk(
      await UpdateDesign({
        action: "Name the logo",
        theme: { brand: { logo: { alt: "Shop" } } },
      }),
      "UpdateDesign",
    );
  });
});
