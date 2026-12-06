import type { ButtonProps } from "@nuxt/ui";
import type { ComponentInfo } from "#dms-core/app/types/page";
import { isString } from "../../../../dms-core/app/utils/type-check";
import { safeLinkTarget } from "./link";
import { isUnsafeOptionKey } from "./renderSafety";

const OPTIONS_NAMING_NO_EVENT: ReadonlySet<string> = new Set([
  "onlineLabel",
  "onlineColor",
]);

/**
 * The first key of `options` that {@link isUnsafeOptionKey} refuses for
 * binding them onto a component or an element, if any.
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
 * with an option {@link unsafeOptionKey} refuses is left out,
 * and a link leads only where {@link safeLinkTarget} allows.
 *
 * A value that is not an array binds no button: a custom table view card
 * rooted on a block that takes `actions` passes it the row actions object of
 * `TableViewCardProps` through its attributes.
 */
export function boundButtons(
  buttons: readonly ButtonProps[] | undefined,
): ButtonProps[] {
  return (buttons instanceof Array ? buttons : []).flatMap((button) =>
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
