import { computed, markRaw, shallowReactive, type ComputedRef } from "vue";
import { browserTimeZone, readerTimeZone } from "../../utils/regional";
import { resolvesPeriodsAsBrowser } from "./periodTimeZone";
import type { PeriodState } from "./types";

interface PeriodScopeRegistry {
  /** The mounted selectors of each scope: the last one sets its period. */
  scopes: Map<string, readonly ComputedRef<PeriodState>[]>;
}

const PERIOD_SCOPES_STATE_KEY = "dms-period-scopes";

function createRegistry(): PeriodScopeRegistry {
  return markRaw({ scopes: shallowReactive(new Map()) });
}

const browserRegistry = createRegistry();

function usePeriodScopeRegistry(): PeriodScopeRegistry {
  if (typeof window !== "undefined") return browserRegistry;
  return useDmsState(PERIOD_SCOPES_STATE_KEY, createRegistry).value;
}

export function registerPeriodScope(
  id: string,
  state: ComputedRef<PeriodState>,
): () => void {
  const registry = usePeriodScopeRegistry();
  registry.scopes.set(id, [...(registry.scopes.get(id) ?? []), state]);
  return () => {
    const mounted = registry.scopes.get(id)?.filter((other) => other !== state);
    if (mounted?.length) registry.scopes.set(id, mounted);
    else registry.scopes.delete(id);
  };
}

const warnedMissingScopes = new Set<string>();
const MISSING_SCOPE_WARN_DELAY_MS = 250;

function deferMissingScopeWarn(
  registry: PeriodScopeRegistry,
  id: string,
): void {
  if (warnedMissingScopes.has(id)) return;
  warnedMissingScopes.add(id);
  if (typeof window === "undefined") return;
  setTimeout(() => {
    if (registry.scopes.has(id)) return;
    console.warn(
      `[dms] periodScope "${id}" is not registered. The consumer will run without period filtering. Add a PeriodSelector with id="${id}" to bind it.`,
    );
  }, MISSING_SCOPE_WARN_DELAY_MS);
}

function readPeriodScope(
  registry: PeriodScopeRegistry,
  id: string,
): PeriodState | null {
  const state = registry.scopes.get(id)?.at(-1);
  if (!state) {
    deferMissingScopeWarn(registry, id);
    return null;
  }
  return state.value;
}

/**
 * The state of a period scope, `null` while no selector registers it.
 *
 * A server render reads it once, as the caller sets up: a selector that sets
 * up later (further down the page) leaves the caller to the browser, whose
 * first render must match the HTML. It also answers `null` for a period the
 * browser could resolve to other bounds: before the browser's cookie names
 * its time zone. A relative preset resolves from the instant the server
 * hands the browser (`serverRenderNow`), so both read the same bounds.
 */
export function usePeriodScope(
  id: string | undefined,
): ComputedRef<PeriodState | null> {
  if (!id) return computed(() => null);
  const registry = usePeriodScopeRegistry();
  if (typeof window !== "undefined")
    return computed(() => readPeriodScope(registry, id));
  const state = readPeriodScope(registry, id);
  const resolvesAsBrowser = state !== null && resolvesPeriodsAsBrowser();
  return computed(() => (resolvesAsBrowser ? state : null));
}

/**
 * The preset of a period scope, `null` while no selector registers it: what
 * a card's period badge names. A server render reads it once, as the caller
 * sets up, like `usePeriodScope`, but whatever bounds the browser would
 * resolve the period to: a preset is the same name on both sides, so the
 * server prints the badge the browser hydrates.
 */
export function usePeriodScopePreset(
  id: string | undefined,
): ComputedRef<PeriodState["preset"] | null> {
  if (!id) return computed(() => null);
  const registry = usePeriodScopeRegistry();
  if (typeof window !== "undefined")
    return computed(() => readPeriodScope(registry, id)?.preset ?? null);
  const preset = readPeriodScope(registry, id)?.preset ?? null;
  return computed(() => preset);
}

/**
 * `url` with `state` as query parameters: `from` / `to`, `compareFrom` /
 * `compareTo` when a comparison range is set, `timeZone`, `preset` and
 * `comparison`. Every period (`all`) has no bounds, so it sends no `from` /
 * `to`, nor the browser's `timeZone` they were resolved in.
 */
export function appendPeriodToUrl(
  url: string | undefined,
  state: PeriodState | null,
): string | undefined {
  if (!url || !state) return url;
  const params = new URLSearchParams();
  if (state.range) {
    params.set("from", state.range.from.toISOString());
    params.set("to", state.range.to.toISOString());
    params.set("timeZone", readerTimeZone() ?? browserTimeZone());
  }
  if (state.compareRange) {
    params.set("compareFrom", state.compareRange.from.toISOString());
    params.set("compareTo", state.compareRange.to.toISOString());
  }
  params.set("preset", state.preset);
  params.set("comparison", state.comparison);
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}${params.toString()}`;
}

/**
 * The comparison a period scope applies, `null` while no selector registers
 * it: `none` too when the selected comparison resolves to no window (every
 * period, `all`, has nothing to compare against), so a consumer hides its
 * comparison exactly when the request carries no `compareFrom` /
 * `compareTo`. A server render reads it once, as the caller sets up, like
 * `usePeriodScopePreset`: the mode is a name, the same on both sides.
 */
export function usePeriodScopeComparison(
  id: string | undefined,
): ComputedRef<PeriodState["comparison"] | null> {
  if (!id) return computed(() => null);
  const registry = usePeriodScopeRegistry();
  if (typeof window !== "undefined")
    return computed(() => effectiveComparison(readPeriodScope(registry, id)));
  const comparison = effectiveComparison(readPeriodScope(registry, id));
  return computed(() => comparison);
}

function effectiveComparison(
  state: PeriodState | null,
): PeriodState["comparison"] | null {
  if (!state) return null;
  return state.compareRange ? state.comparison : "none";
}
