import { isRecord } from "#dms-core/app/entries/utils/record";
import { isString } from "#dms-core/app/utils/type-check";

function declaresType(
  option: Parameters<typeof isRecord>[0],
  typeId: string,
): boolean {
  if (!isRecord(option) || isString(option.componentName)) return false;
  const { type } = option;
  return (
    (isRecord(type) ? type.id : type) === typeId ||
    Object.values(option).some((nested) => declaresType(nested, typeId))
  );
}

/**
 * Whether one of a page's `blocks` declares a column, a column's display or a
 * field of the data type `typeId`, outside the components its options nest,
 * such as a form that opens later.
 */
export function blocksDeclareType(
  blocks: readonly ComponentInfo[],
  typeId: string,
): boolean {
  return blocks.some(({ options }) => declaresType(options, typeId));
}
