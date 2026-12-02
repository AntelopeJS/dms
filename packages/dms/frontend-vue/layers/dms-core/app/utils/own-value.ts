/**
 * The value `table` holds under `key` itself, or `undefined` for a key only
 * `Object.prototype` supplies (`constructor`, `toString`). Through a Vue
 * reactive table the read stays tracked while the key is absent, so an effect
 * that read it re-runs once the key is written.
 */
export function ownValue<Value>(
  table: Readonly<Record<string, Value>>,
  key: string,
): Value | undefined {
  return Reflect.has(table, key) && Object.hasOwn(table, key)
    ? table[key]
    : undefined;
}
