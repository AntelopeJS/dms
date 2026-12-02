/**
 * `ownValue` reads only a table's own keys, and an effect over a reactive
 * table re-runs when an absent key is written.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from "vitest";
import { computed, ref } from "vue";
import { ownValue } from "#dms-core/app/utils/own-value";

describe("ownValue", () => {
  it("answers undefined for a key Object.prototype supplies (fails on a plain table[key] read)", () => {
    expect(ownValue<number>({}, "constructor")).toBeUndefined();
    expect(ownValue({ toString: 1 }, "toString")).toBe(1);
  });

  it("re-runs a computed once an absent key is written (fails when only Object.hasOwn reads the reactive table)", () => {
    const state = ref<Record<string, number>>({});
    const value = computed(() => ownValue(state.value, "count"));
    expect(value.value).toBeUndefined();
    state.value["count"] = 3;
    expect(value.value).toBe(3);
  });
});
