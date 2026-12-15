import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { KeyValueList } from "@antelopejs/interface-dms/base";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";

const MODULE_SAMPLE = `export const demoModule = RegisterModule({
  id: "demo",
  title: "Demo Module",
  landingPage: "contact",
});`;

@RegisterPage()
export class DemoModuleWelcomePage extends PageController("welcome", {
  displayName: "Welcome",
  icon: "i-ph-house",
  module: "demo",
  order: 0,
  description:
    "Demonstrates: RegisterModule and the module sidebar. The module opens on Contact Form (landingPage), not on this first page.",
}) {
  static module = KeyValueList({
    title: "What this module shows",
    items: [
      {
        label: 'landingPage: "contact"',
        value: "/modules/demo opens Contact Form",
        detail:
          "Without it, the module opens on its first page by order: this one.",
      },
      {
        label: "defaultCategory",
        value: "Demo Pages",
        detail: "Groups the pages that declare module but no category.",
      },
      {
        label: "In-module category",
        value: "Tools",
        detail:
          'A Category({ module: "demo" }) of its own, under the default one.',
      },
      {
        label: "Module-scoped sidebar widget",
        value: "SidebarWidgetModuleDemo",
        detail: "Shows only inside this module's sidebar.",
      },
      {
        label: "Custom components",
        value:
          "PlaygroundCodeBlock, FormRequiredLegendDemo, PlaygroundSeatMeter",
        detail:
          "The mockup's Components tab lists PlaygroundSeatMeter, which declares a level and a sample, and draws it on that sample. It leaves out the other two: a custom component is listed only when it declares both.",
      },
      {
        label: "Catalog tile",
        value: "version, catalogCategory, status, readout",
        type: "link",
        to: "/modules",
        detail:
          "Open the module catalog: the Plain Module's state changes at every load.",
      },
    ],
  });

  static sample = CustomComponent("PlaygroundCodeBlock")
    .options({ filename: "demo-module/index.ts", code: MODULE_SAMPLE })
    .meta({
      name: "Module sample",
      description: "The registration of this module, as a code card.",
      icon: "i-ph-code",
    });

  static legend = CustomComponent("FormRequiredLegendDemo").meta({
    name: "Required legend",
    description: "A hand-built form that marks its required fields.",
    icon: "i-ph-asterisk",
  });

  static seats = CustomComponent("PlaygroundSeatMeter")
    .options({ title: "Seats in use", seats: 3, limit: 10 })
    .meta({
      name: "Seat meter",
      description: "A seat quota as a count, a status and a bar.",
      icon: "i-ph-users-three",
      level: "molecule",
      madeOf: ["card", "status"],
      sample: { options: { title: "Team seats", seats: 9, limit: 10 } },
    });
}
