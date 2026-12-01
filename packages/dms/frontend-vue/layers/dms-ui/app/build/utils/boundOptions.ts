/**
 * The options a block binds onto a component or an element it draws, as page
 * data hands them: a field's input, a card's component, a button.
 *
 * @packageDocumentation
 */

import type { ButtonProps } from "@nuxt/ui";
import type { ComponentInfo } from "#dms-core/app/types/page";
import { isString } from "../../../../dms-core/app/utils/type-check";
import { safeLinkTarget } from "./link";
import { isUnsafeOptionKey } from "./renderSafety";

/**
 * Options a data type hands its component whose names start with `on` but
 * name no event: the `status` type's labels and colours. Bound onto an
 * element, they are plain attributes.
 */
const OPTIONS_NAMING_NO_EVENT: ReadonlySet<string> = new Set([
  "onlineLabel",
  "onlineColor",
]);

/**
 * The first key of `options` that binding them onto a component or an
 * element would write into the page as markup, a script or a style, if any.
 */
export function unsafeOptionKey(
  options: ComponentInfo["options"] | null,
): string | undefined {
  return Object.keys(options ?? {}).find(
    (key) => !OPTIONS_NAMING_NO_EVENT.has(key) && isUnsafeOptionKey(key),
  );
}

function linkTarget(to: ButtonProps["to"]): string | undefined {
  return isString(to) ? safeLinkTarget(to) : undefined;
}

/**
 * The buttons page data hands a block, as the block may bind them: a button
 * with an option that would write markup, a script or a style is left out,
 * and a link leads only where {@link safeLinkTarget} allows.
 */
export function boundButtons(
  buttons: readonly ButtonProps[] | undefined,
): ButtonProps[] {
  return (buttons ?? []).flatMap((button) =>
    unsafeOptionKey(button)
      ? []
      : [
          {
            ...button,
            to: linkTarget(button.to),
            href: linkTarget(button.href),
          },
        ],
  );
}
