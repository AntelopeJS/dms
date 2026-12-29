import {
  createApp,
  defineComponent,
  provide,
  shallowRef,
  type App,
  type Component,
  type VNode,
} from "vue";
import { Passthrough } from "./passthrough";

const mounted: App[] = [];

const DEFAULT_COMPONENTS = {
  UKbd: Passthrough,
  UPopover: Passthrough,
  UDropdownMenu: Passthrough,
  UTooltip: Passthrough,
  UIcon: Passthrough,
} satisfies Record<string, Component>;

export type TableSharedStub = NonNullable<Parameters<typeof provide>[1]>;

/** Mounts a table subcomponent with `tableSharedData` provided and common UI stubs registered. */
export function mountTablePart(
  render: () => VNode,
  shared: TableSharedStub = {},
  components: Record<string, Component> = {},
): HTMLElement {
  const Host = defineComponent({
    setup() {
      provide(
        "tableSharedData",
        shallowRef({ emits: () => undefined, ...shared }),
      );
      return render;
    },
  });
  const app = createApp(Host);
  for (const [name, component] of Object.entries({
    ...DEFAULT_COMPONENTS,
    ...components,
  })) {
    app.component(name, component);
  }
  const container = document.createElement("div");
  document.body.append(container);
  app.mount(container);
  mounted.push(app);
  return container;
}

/** Unmounts every table part mounted with {@link mountTablePart} and clears the document body. */
export function unmountTableParts(): void {
  mounted.splice(0).forEach((app) => app.unmount());
  document.body.replaceChildren();
}
