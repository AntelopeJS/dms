export function words(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.toLowerCase());
}

/** Words whose singular is spelled like their plural, and words that are singular already. */
const SINGULAR = /(?:(?<!nur)series|species|news|ss|us|is)$/i;
/** Plurals that only add an `s` to a word ending in `e`, where their ending says otherwise. */
const ADDS_S = /(?:movies|cookies|(?:^|[^eo])aches|niches)$/i;
/** Plurals that add `es`: `addresses`, `boxes`, `branches`, `dishes`, `statuses`. */
const ADDS_ES = /(?:ss|x|ch|sh|(?:stat|camp|vir|bon|cens|corp|(?<!a)b)us)es$/i;

/** A relation name's singular, as class names take it: `accounts` → `account`. */
export function singular(name: string): string {
  if (SINGULAR.test(name)) {
    return name;
  }
  if (ADDS_S.test(name)) {
    return name.slice(0, -1);
  }
  if (ADDS_ES.test(name)) {
    return name.slice(0, -2);
  }
  if (name.endsWith("ies")) {
    return `${name.slice(0, -3)}y`;
  }
  return name.endsWith("s") ? name.slice(0, -1) : name;
}

/** A database name as a person reads it, in any alphabet: `ordered_at` → `Ordered at`. */
export function humanized(name: string): string {
  const spaced = name
    .normalize("NFC")
    .replaceAll(/([\p{Ll}\d])(\p{Lu})/gu, "$1 $2")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((part) => part.length > 0)
    .join(" ")
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
