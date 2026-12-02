import { defineAsyncComponent, type Component } from "vue";

interface VueModule {
  default: Component;
}

/** A component whose file loads on demand: the registry's blocks, pages, layouts and error pages. */
export function lazyComponent(loader: () => Promise<VueModule>): Component {
  return defineAsyncComponent(async () => (await loader()).default);
}
