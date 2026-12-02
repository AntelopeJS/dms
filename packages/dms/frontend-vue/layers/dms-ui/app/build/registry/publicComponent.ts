import type { Component } from "vue";
import { resolveDmsComponent } from "#dms/frontend-module";
import type { PublicComponentName } from "./publicComponents.generated";

/**
 * The component registered under a public component's name: the one a
 * project registered in its place, else the DMS's own. Script code renders
 * a public component through it, as a template does by its tag, so a
 * replacement reaches every view.
 */
export function publicComponent(name: PublicComponentName): Component {
  const component = resolveDmsComponent(name);
  if (!component) throw new Error(`No component is registered as ${name}.`);
  return component;
}
