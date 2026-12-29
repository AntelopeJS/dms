/** A component name as the registry compares it: case, a leading `lazy` and every non-alphanumeric character dropped. */
export function componentRegistryKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/^lazy/, "");
}
