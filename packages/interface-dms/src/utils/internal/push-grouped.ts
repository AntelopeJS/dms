/** @internal */
export function pushGrouped<K, V>(groups: Map<K, V[]>, key: K, value: V): void {
  const existing = groups.get(key) ?? [];
  existing.push(value);
  groups.set(key, existing);
}
