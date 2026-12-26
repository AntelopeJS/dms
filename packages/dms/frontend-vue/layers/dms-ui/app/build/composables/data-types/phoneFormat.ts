import { shallowRef } from "vue";
import type { formatPhone } from "../../utils/phoneNumber";
import { blocksDeclareType } from "./declaredTypes";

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

/** Loads the formatter with the code of a page when one of its `blocks` declares a phone. */
export async function preloadPhoneFormat(
  blocks: readonly ComponentInfo[],
): Promise<void> {
  if (!blocksDeclareType(blocks, PHONE_TYPE)) return;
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
