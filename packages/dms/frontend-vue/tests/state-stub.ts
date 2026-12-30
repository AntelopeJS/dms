import { ref, shallowRef, type Ref } from "vue";

/** What a stubbed `useDmsState` can hold: the JSON-like values the layer keeps. */
export type StateValue = string | number | boolean | object | null | undefined;

/** A stub of `useDmsState` that hands out a new ref on every call. */
export const freshDmsState = (
  _key: string,
  initial: () => StateValue,
): Ref<StateValue> => ref<StateValue>(initial());

/** A stub of `useDmsState` that keeps one ref per key in `states`. */
export const sharedDmsState =
  <T = StateValue>(states: Map<string, Ref<T>>) =>
  (key: string, initial: () => T): Ref<T> => {
    const known = states.get(key);
    if (known) return known;
    const created: Ref<T> = shallowRef<T>(initial());
    states.set(key, created);
    return created;
  };

/** A stub of `useDmsCookie` that keeps one ref per key in `cookies`. */
export const sharedDmsCookie =
  <T = StateValue>(cookies: Map<string, Ref<T>>) =>
  (key: string, options: { default: () => T }): Ref<T> =>
    sharedDmsState(cookies)(key, options.default);
