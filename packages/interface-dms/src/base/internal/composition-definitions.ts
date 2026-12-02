/** @internal @packageDocumentation */
import { InterfaceFunction } from "@antelopejs/interface-core";
import type { CompositionDefinition } from "../composition-definition";

/**
 * The named composition `name` as `design/components/<name>.json` holds it
 * now, or undefined when there is none or it does not read as one. Declared
 * alone at its subpath: binding it walks no schema of the composition
 * contract.
 *
 * @internal
 */
export const ReadCompositionDefinition =
  InterfaceFunction<
    (name: string) => Promise<CompositionDefinition | undefined>
  >();
