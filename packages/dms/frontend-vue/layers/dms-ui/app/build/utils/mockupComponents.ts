import { isString } from "../../../../dms-core/app/utils/type-check";
import { isObjectValue } from "./json";
import { MOCKUP_SKETCH_TYPE, type MockupSpecNode } from "./mockupSpec";

/** The block type a composition is written as. */
const COMPOSITION_TYPE = "Composition";

/** The endpoint that converts a custom section into a reusable component. */
export const MOCKUP_COMPONENTS_ENDPOINT = "/api/mockup-components";

/**
 * A reusable component's name, its file name in `design/components/`:
 * lowercase words joined by `-`, 64 characters at most.
 */
export const COMPONENT_NAME_PATTERN = /^(?=.{1,64}$)[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** What a custom section is drawn with: a sketch, or a composition of the registry's atoms. */
export type CustomSection = "sketch" | "composition";

/** The reusable component the sketch `node` became, by name; undefined for any other node. */
export function linkedComponentOf(
  node: MockupSpecNode | undefined,
): string | undefined {
  if (node?.type !== MOCKUP_SKETCH_TYPE) return undefined;
  const link = node.options?.component;
  return isObjectValue(link) && isString(link.name) ? link.name : undefined;
}

/**
 * What `node` converts from into a reusable component: a sketch not linked
 * to one yet, or a Composition drawing its own tree; undefined for any other
 * node.
 */
export function customSectionOf(
  node: MockupSpecNode | undefined,
): CustomSection | undefined {
  if (node?.type === MOCKUP_SKETCH_TYPE) {
    return linkedComponentOf(node) === undefined ? "sketch" : undefined;
  }
  const options = node?.options ?? {};
  const ownTree =
    node?.type === COMPOSITION_TYPE &&
    Object.hasOwn(options, "tree") &&
    !Object.hasOwn(options, "uses");
  return ownTree ? "composition" : undefined;
}
