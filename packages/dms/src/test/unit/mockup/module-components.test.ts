import { GetMetadata } from "@antelopejs/interface-core";
import { RunWithModuleContext } from "@antelopejs/interface-core/modules";
import { Card } from "@antelopejs/interface-dms/base/card";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import type { Component } from "@antelopejs/interface-dms/component";
import {
  internal as pageInternal,
  type ModuleInfo,
  PageController,
  PageMetadata,
  RegisterModule,
} from "@antelopejs/interface-dms/page";
import { moduleRootCategories } from "@antelopejs/interface-dms/page/internal/registry";
import { expect } from "chai";
import { readRegistrySnapshot } from "../../../implementations/dms/services";
import {
  compileSpecWithModules,
  DMS_PACKAGE,
  type MockupModuleComponent,
  mockupNameSchema,
  parseSpec,
  readModuleComponents,
  stateParts,
} from "../../../mockup";
import { moduleContext, runningModule } from "../../helpers/mockup-modules";

/** The project's module, and the one the DMS registers as the AntelopeJS module `DMS_RUNTIME`. */
const FLEET = "mcomp-fleet";
const DMS_ROOT = "mcomp-dms";
const OWNER = "mcomp-fleet-module";
const DMS_RUNTIME = "mcomp-dms-module";

const TAGGED = CustomComponent("McompVehicleCard").meta({
  name: "Vehicle card",
  description: "A vehicle with its status.",
  icon: "i-ph-truck",
  level: "molecule",
  madeOf: ["card", "button"],
});
const UNTAGGED = CustomComponent("McompRouteMap");
const EXTENDED = CustomComponent("McompFleetBanner").meta({
  name: "Fleet banner",
});

/** Registers, as `owner`, the root `info` and one page filed under it that declares `components`; answers how to undo it. */
async function registerModule(
  owner: string,
  info: ModuleInfo,
  components: Record<string, Component>,
): Promise<Array<() => void>> {
  const undo: Array<() => void> = [];
  await RunWithModuleContext({ module: owner }, async () => {
    const root = RegisterModule(info);
    undo.push(() => {
      pageInternal.RegisterModule.unregister(info);
      pageInternal.RegisterCategory.unregister(root);
      moduleRootCategories.delete(info.id);
    });
    const page = PageController(`${info.id}-page`, {
      displayName: info.title,
      module: info.id,
    });
    const metadata = GetMetadata(page, PageMetadata);
    for (const [key, component] of Object.entries(components)) {
      metadata.SetComponent(key, component);
    }
    await metadata.Register();
    undo.push(() => metadata.Dispose());
  });
  return undo;
}

/** Registers, as `OWNER`, an extension of a page no module registers, contributing `component`. */
async function registerExtension(component: Component): Promise<() => void> {
  const extension = {
    extensionName: "McompFleetExtension",
    targetFullId: "mcomp-elsewhere.page",
    components: [{ key: "banner", component, side: "end" as const, order: 0 }],
  };
  await RunWithModuleContext({ module: OWNER }, async () => {
    pageInternal.RegisterPageExtension.register(extension);
  });
  return () => pageInternal.RegisterPageExtension.unregister(extension);
}

/** What the test's two modules register, read with the DMS running as `DMS_RUNTIME`. */
function readTestComponents(): MockupModuleComponent[] {
  return readModuleComponents(readRegistrySnapshot(), [
    runningModule(DMS_PACKAGE, DMS_RUNTIME),
  ]).filter((entry) => entry.module === FLEET || entry.module === DMS_ROOT);
}

describe("[unit] the custom components a mockup reads from the project's modules", () => {
  let undo: Array<() => void> = [];

  before(async () => {
    undo = [
      ...(await registerModule(
        OWNER,
        {
          id: FLEET,
          title: "Fleet",
          description: "Vehicles and routes.",
          icon: "i-ph-truck",
        },
        {
          vehicle: TAGGED,
          map: CustomComponent("McompMapFrame").child("map", UNTAGGED),
          summary: Card({ title: "Summary" }),
        },
      )),
      ...(await registerModule(
        DMS_RUNTIME,
        {
          id: DMS_ROOT,
          title: "DMS",
          description: "The DMS itself.",
          icon: "i-ph-gear",
        },
        { owned: CustomComponent("McompDmsOwned") },
      )),
      await registerExtension(EXTENDED),
    ];
  });

  after(() => {
    for (const restore of undo.reverse()) restore();
  });

  it("lists a tagged component with its module, name, description, icon, level and parts (fails when the anatomy or the module is not carried)", () => {
    expect(readTestComponents()[0]).to.deep.equal({
      componentName: "McompVehicleCard",
      module: FLEET,
      moduleTitle: "Fleet",
      name: "Vehicle card",
      description: "A vehicle with its status.",
      icon: "i-ph-truck",
      level: "molecule",
      madeOf: ["card", "button"],
    });
  });

  it("lists an untagged component nested in another under its component name and with no level (fails when nested children are not walked, or an untagged one gets a level)", () => {
    const found = readTestComponents();

    expect(
      found.find((entry) => entry.componentName === "McompRouteMap"),
    ).to.deep.equal({
      componentName: "McompRouteMap",
      module: FLEET,
      moduleTitle: "Fleet",
      name: "McompRouteMap",
    });
  });

  it("lists the components of the page extensions the module's AntelopeJS module registers (fails when extensions are left out)", () => {
    expect(
      readTestComponents().find(
        (entry) => entry.componentName === "McompFleetBanner",
      ),
    ).to.deep.equal({
      componentName: "McompFleetBanner",
      module: FLEET,
      moduleTitle: "Fleet",
      name: "Fleet banner",
    });
  });

  it("leaves out a core block type (fails when a block type's component is read as a custom one)", () => {
    expect(
      readTestComponents().map((entry) => entry.componentName),
    ).to.deep.equal([
      "McompVehicleCard",
      "McompMapFrame",
      "McompRouteMap",
      "McompFleetBanner",
    ]);
  });

  it("leaves out the components of a root the DMS itself registers (fails when the DMS's own roots are read as the project's modules)", () => {
    expect(
      readTestComponents().filter((entry) => entry.module === DMS_ROOT),
    ).to.deep.equal([]);
    expect(
      readModuleComponents(readRegistrySnapshot(), [])
        .filter((entry) => entry.module === DMS_ROOT)
        .map((entry) => entry.componentName),
    ).to.deep.equal(["McompDmsOwned"]);
  });
});

describe("[unit] the custom components of the project's modules in a mockup's state", () => {
  const spec = (() => {
    const read = parseSpec(
      JSON.stringify({
        version: 1,
        pages: [{ id: "home", title: "Home", tree: [] }],
      }),
    );
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    return read.spec;
  })();
  const compile = (moduleComponents?: MockupModuleComponent[]) =>
    compileSpecWithModules(
      mockupNameSchema.parse("demo"),
      spec,
      undefined,
      async () => ({
        ...moduleContext(),
        ...(moduleComponents && { moduleComponents }),
      }),
    );
  const vehicle: MockupModuleComponent = {
    componentName: "McompVehicleCard",
    module: FLEET,
    moduleTitle: "Fleet",
    name: "Vehicle card",
  };

  it("carries the components the loader read into the state and its parts (fails when the viewer never learns them)", async () => {
    const compiled = await compile([vehicle]);

    expect(compiled.moduleComponents).to.deep.equal([vehicle]);
    expect(stateParts(compiled).moduleComponents).to.deep.equal([vehicle]);
  });

  it("leaves the key out when the loader read none (fails when an empty list is carried)", async () => {
    expect(await compile([])).to.not.have.property("moduleComponents");
    expect(await compile()).to.not.have.property("moduleComponents");
  });
});
