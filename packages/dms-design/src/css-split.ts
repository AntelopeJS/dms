/** The parts of `text` between its top-level commas, trimmed: a comma inside parentheses stays in its part. */
export function topLevelArguments(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    if (text[index] === ")") depth -= 1;
    if (text[index] === "," && depth === 0) {
      parts.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts;
}

/** The words of `text` between its top-level spaces: a space inside parentheses stays in its word. */
export function topLevelWords(text: string): string[] {
  const words: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index <= text.length; index += 1) {
    const character = text[index];
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (index === text.length || (depth === 0 && /\s/u.test(character ?? ""))) {
      if (index > start) words.push(text.slice(start, index));
      start = index + 1;
    }
  }
  return words;
}
