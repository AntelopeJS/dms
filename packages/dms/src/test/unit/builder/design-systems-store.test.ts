import fs from "node:fs";
import { expect } from "chai";
import {
  DEFAULT_DESIGN_SYSTEM,
  designSystemNameSchema,
  designSystemDirectory,
  freeDesignSystemName,
  listDesignSystems,
  stageDesignSystem,
  FileBatch,
} from "../../../implementations/dms-builder/engine";
import {
  createDesignFixture,
  designPath,
  destroyDesignFixture,
} from "./helpers/design-harness";
import { projectPath } from "./helpers/design-draft-harness";
import { projectFile } from "./helpers/design-systems-harness";

const name = (value: string) => designSystemNameSchema.parse(value);

function makeSystem(folder: string): void {
  fs.mkdirSync(projectPath("design-systems", folder), { recursive: true });
}

describe("the design systems of a project", () => {
  beforeEach(() => {
    createDesignFixture();
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("lists default alone, on the platform and over design/, when design-systems/ does not exist", () => {
    expect(listDesignSystems()).to.deep.equal([
      {
        name: DEFAULT_DESIGN_SYSTEM,
        directory: designPath(""),
        platform: true,
      },
    ]);
  });

  it("lists default first even when design/ does not exist", () => {
    makeSystem("shop");
    expect(listDesignSystems().map((system) => system.name)).to.deep.equal([
      "default",
      "shop",
    ]);
  });

  it("lists the folders of design-systems/ by name, not on the platform, and skips a file, a link, an invalid name and default", () => {
    makeSystem("shop");
    makeSystem("kiosk");
    makeSystem("default");
    makeSystem("Not Valid");
    fs.writeFileSync(projectPath("design-systems", "notes"), "");
    fs.symlinkSync(
      projectPath("design-systems", "shop"),
      projectPath("design-systems", "alias"),
    );
    expect(listDesignSystems()).to.deep.equal([
      {
        name: "default",
        directory: designSystemDirectory(DEFAULT_DESIGN_SYSTEM),
        platform: true,
      },
      {
        name: "kiosk",
        directory: projectPath("design-systems", "kiosk"),
        platform: false,
      },
      {
        name: "shop",
        directory: projectPath("design-systems", "shop"),
        platform: false,
      },
    ]);
  });

  it("lists default alone, on the platform, when design-systems/ is a link, as the dashboard build reads it (fails when the listing follows the link)", () => {
    fs.mkdirSync(projectPath("elsewhere", "shop"), { recursive: true });
    fs.writeFileSync(
      projectPath("elsewhere", "platform.json"),
      '{"platform":"shop"}',
    );
    fs.symlinkSync(projectPath("elsewhere"), projectPath("design-systems"));
    expect(listDesignSystems()).to.deep.equal([
      {
        name: DEFAULT_DESIGN_SYSTEM,
        directory: designPath(""),
        platform: true,
      },
    ]);
  });

  it("answers the wanted name when it is free", () => {
    expect(freeDesignSystemName(name("shop"))).to.equal("shop");
  });

  it("answers the next suffix for a name a folder, a file or a dangling link holds, and for default", () => {
    makeSystem("shop");
    fs.writeFileSync(projectPath("design-systems", "shop-2"), "");
    fs.symlinkSync(
      projectPath("nowhere"),
      projectPath("design-systems", "shop-3"),
    );
    expect(freeDesignSystemName(name("shop"))).to.equal("shop-4");
    expect(freeDesignSystemName(DEFAULT_DESIGN_SYSTEM)).to.equal("default-2");
  });

  it("cuts a name of 64 characters for its suffix and drops the dash the cut leaves, so the result is a valid name", () => {
    const wanted = name(`${"a".repeat(61)}-bc`);
    expect(wanted).to.have.length(64);
    makeSystem(wanted);
    expect(freeDesignSystemName(wanted)).to.equal(`${"a".repeat(61)}-2`);
    const plain = name("b".repeat(64));
    makeSystem(plain);
    expect(freeDesignSystemName(plain)).to.equal(`${"b".repeat(62)}-2`);
  });

  it("stages the files under the system's folder and writes nothing until the batch flushes", () => {
    const batch = new FileBatch();
    stageDesignSystem(
      batch,
      name("shop"),
      new Map([
        ["theme.json", Buffer.from("{}")],
        ["brand/logo.svg", Buffer.from("<svg/>")],
      ]),
    );
    expect(fs.existsSync(projectPath("design-systems"))).to.equal(false);
    batch.flush();
    expect(
      projectFile("design-systems", "shop", "theme.json").toString("utf8"),
    ).to.equal("{}");
    expect(
      fs.existsSync(projectPath("design-systems", "shop", "brand", "logo.svg")),
    ).to.equal(true);
  });

  it("refuses to write the default system, so design/ is never reached through design-systems/", () => {
    expect(() =>
      stageDesignSystem(
        new FileBatch(),
        DEFAULT_DESIGN_SYSTEM,
        new Map([["theme.json", Buffer.from("{}")]]),
      ),
    ).to.throw();
  });
});
