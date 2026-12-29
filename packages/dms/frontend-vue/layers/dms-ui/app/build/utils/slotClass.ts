import type { InputProps } from "@nuxt/ui/components/Input.vue";
import { isFunction } from "#dms-core/app/utils/type-check";

type SlotClass = NonNullable<InputProps["ui"]>["base"];

/**
 * The class of one part of a Nuxt UI control: the caller's, merged over the
 * field's own. A function, which replaces the classes of the part, gets the
 * field's own with the defaults.
 */
export function mergeSlotClass(own: string, theirs: SlotClass): SlotClass {
  return isFunction(theirs)
    ? (defaults: string) => theirs(`${defaults} ${own}`)
    : [own, theirs];
}
