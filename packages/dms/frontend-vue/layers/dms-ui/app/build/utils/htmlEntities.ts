const ENTITY_PATTERN = /&(#x[\da-f]+|#\d+|[a-z]+);/gi;
const LAST_CODE_POINT = 0x10ffff;
const NAMED_ENTITIES = new Map<string, string>([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", "\u00A0"],
]);

/** HTML entities as the characters they stand for (`&amp;` is "&", `&#233;` is "é"). */
export function decodeEntities(text: string): string {
  return text.replace(ENTITY_PATTERN, (entity, name: string) => {
    const lower = name.toLowerCase();
    if (!lower.startsWith("#")) return NAMED_ENTITIES.get(lower) ?? entity;
    const code = Number(lower.replace("#x", "0x").replace("#", ""));
    return code <= LAST_CODE_POINT ? String.fromCodePoint(code) : entity;
  });
}
