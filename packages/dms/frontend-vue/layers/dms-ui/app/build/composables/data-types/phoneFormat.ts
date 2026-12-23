import { shallowRef } from "vue";
import { isRecord } from "#dms-core/app/entries/utils/record";
import { isString } from "#dms-core/app/utils/type-check";
import type { formatPhone } from "../../utils/phoneNumber";

const PHONES_DRAWN_STATE = "dms.phoneFormat.isUsed";
const PHONE_TYPE = "phone";

const format = shallowRef<typeof formatPhone>();
let loading: Promise<void> | undefined;

const isUsedByServerRender = () =>
  useDmsState<true | undefined>(PHONES_DRAWN_STATE, undefined, {
    transfer: true,
  });

function startLoading(): void {
  loading ??= import("../../utils/phoneNumber").then(
    (module) => {
      format.value = module.formatPhone;
    },
    () => {
      format.value = (value) => value;
    },
  );
}

/**
 * Before the app renders: a server always has the formatter, and a browser
 * waits for it when the page it hydrates shows a phone number, so both write
 * the same text.
 */
export async function preparePhoneFormat(): Promise<void> {
  const isUsed = isUsedByServerRender();
  if (!import.meta.env.SSR && !isUsed.value) return;
  startLoading();
  await loading;
}

/** Whether a block's options declare a column or a field of the phone type, outside the components they nest, such as a form that opens later. */
function declaresPhone(option: Parameters<typeof isRecord>[0]): boolean {
  if (!isRecord(option) || isString(option.componentName)) return false;
  const { type } = option;
  return (
    (isRecord(type) ? type.id : type) === PHONE_TYPE ||
    Object.values(option).some(declaresPhone)
  );
}

/** Loads the formatter with the code of a page when one of its `blocks` declares a phone. */
export async function preloadPhoneFormat(
  blocks: readonly ComponentInfo[],
): Promise<void> {
  if (!blocks.some(({ options }) => declaresPhone(options))) return;
  startLoading();
  await loading;
}

/**
 * How a stored phone number reads (see `formatPhone`), or `null` until the
 * formatter is in: what draws it then draws it again.
 */
export function phoneText(value: string): string | null {
  if (import.meta.env.SSR) isUsedByServerRender().value = true;
  startLoading();
  return format.value?.(value) ?? null;
}
