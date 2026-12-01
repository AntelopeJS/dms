/**
 * The component page data names inside a block (a field's input, a card, a
 * row's detail band, a modal's body), for a `<component :is>` that binds the
 * options the data gives it.
 *
 * @packageDocumentation
 */

import { h, markRaw, type Component, type FunctionalComponent } from "vue";
import type { ComponentInfo } from "#dms-core/app/types/page";
import { isString } from "../../../../dms-core/app/utils/type-check";
import BlockPreviewIssue from "../components/block-preview/BlockPreviewIssue.vue";
import type { PreviewIssue } from "./blockPreview";
import { unsafeOptionKey } from "./boundOptions";

/** Draws `issue` where a refused component was asked for, whatever its caller binds. */
function issueComponent(issue: PreviewIssue): Component {
  const Issue: FunctionalComponent = () => h(BlockPreviewIssue, { issue });
  Issue.inheritAttrs = false;
  return markRaw(Issue);
}

/** Finds the component registered under a name, as `resolveDmsComponent` does. */
export type ComponentLookup = (name: string) => Component | undefined;

/**
 * The component `info` names, found by `lookup`: the registered component,
 * or an issue in its place when no component has the name or an option
 * would write markup, a script or a style into the page. Never the name
 * itself, which Vue would draw as an element of that tag with the options as
 * its attributes.
 */
export function resolveDataComponent(
  info: ComponentInfo & { componentName: string },
  lookup: ComponentLookup,
): Component;
export function resolveDataComponent(
  info: ComponentInfo | null | undefined,
  lookup: ComponentLookup,
): Component | undefined;
export function resolveDataComponent(
  info: ComponentInfo | null | undefined,
  lookup: ComponentLookup,
): Component | undefined {
  if (!info) return undefined;
  const name: unknown = info.componentName;
  if (!isString(name) || !name) return undefined;
  const component = lookup(name);
  if (!component) return issueComponent({ key: "unknown_component", name });
  const option = unsafeOptionKey(info.options);
  return option
    ? issueComponent({ key: "unsafe_option", name, value: option })
    : component;
}
