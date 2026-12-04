import { useDmsRuntimeConfig } from "#dms/frontend-module";

/** What a project that sets no `currency` writes its amounts in. */
export const FALLBACK_CURRENCY = "EUR";

/**
 * The ISO 4217 code a block writes an amount in when it names none: the
 * `currency` of the DMS module config, `"EUR"` when it sets none. It comes
 * from the public runtime config, which the server render and the browser
 * both hold, so no figure changes currency after load. A block's own
 * `currencyCode`, and a value's own `currency`, win over it.
 *
 * Reads the config at each call: use it inside a `computed` or a render.
 */
export const useDefaultCurrency = (): string =>
  useDmsRuntimeConfig().public.dms?.currency ?? FALLBACK_CURRENCY;
