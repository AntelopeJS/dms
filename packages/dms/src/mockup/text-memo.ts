import { createHash } from "node:crypto";

/**
 * How many characters of texts the answers of one generation of a
 * {@link TextMemo} were read from: the sketches of one compile of the largest
 * spec, whose JSON holds at most 16 MiB, so a compile finds what the compile
 * before it kept.
 */
const GENERATION_CHARACTERS = 16 * 1024 * 1024;

/** What an entry weighs besides its texts: its key and its place in the map, in characters. */
const ENTRY_CHARACTERS = 64;

/** The SHA-256 of `texts`, each framed by its length in UTF-16 code units and hashed as those units, so no two lists share a key. */
function keyOf(texts: readonly (string | undefined)[]): string {
  const hash = createHash("sha256");
  for (const text of texts) {
    if (text === undefined) {
      hash.update("-;");
    } else {
      hash.update(`${text.length};`).update(text, "utf16le");
    }
  }
  return hash.digest("base64");
}

/**
 * The answers of a pure read of long texts, kept by the digest of the texts,
 * so each compile of a spec reads again only the texts the compiles before it
 * did not. An answer is weighed by the length of the texts it was read from,
 * which bounds what it holds of them, and the answers sit in two generations:
 * when the newer one passes {@link GENERATION_CHARACTERS}, the older one is
 * dropped.
 */
export class TextMemo<T> {
  private current = new Map<string, T>();
  private previous = new Map<string, T>();
  private held = 0;

  /**
   * What `read` answers for `texts`: a kept answer that `holds` accepts, or
   * else a new one, kept in its place. `holds` checks what else the answer
   * read besides `texts`.
   */
  read(
    texts: readonly (string | undefined)[],
    read: () => T,
    holds: (kept: T) => boolean = () => true,
  ): T {
    const key = keyOf(texts);
    const current = this.current.get(key);
    if (current !== undefined && holds(current)) return current;
    const previous = this.previous.get(key);
    const answer =
      previous !== undefined && holds(previous) ? previous : read();
    const weight = texts.reduce(
      (total, text) => total + (text?.length ?? 0),
      ENTRY_CHARACTERS,
    );
    if (this.held + weight > GENERATION_CHARACTERS) {
      this.previous = this.current;
      this.current = new Map();
      this.held = 0;
    }
    this.current.set(key, answer);
    this.held += weight;
    return answer;
  }
}
