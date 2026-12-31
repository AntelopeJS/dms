/** The states of the HTML tokenizer a tag's attributes go through, as the HTML spec names them. */
type ScanState =
  | "data"
  | "tagOpen"
  | "endTagOpen"
  | "tagName"
  | "beforeName"
  | "name"
  | "afterName"
  | "beforeValue"
  | "doubleQuoted"
  | "singleQuoted"
  | "unquoted"
  | "afterQuoted"
  | "selfClosing";

/** Where one character takes the tokenizer: its next state, whether it starts an attribute, and whether that state reads the same character again. */
interface Step {
  next: ScanState;
  starts?: boolean;
  again?: boolean;
}

/** HTML's whitespace, once its newlines are normalized: tab, line feed, form feed and space, carriage return included before normalization. */
function isSpace(character: string): boolean {
  return (
    character === " " ||
    character === "\t" ||
    character === "\n" ||
    character === "\f" ||
    character === "\r"
  );
}

/** Whether `character` is an ASCII letter, the only letters that open a tag. */
function isLetter(character: string): boolean {
  return /^[A-Za-z]$/.test(character);
}

const STEPS: Record<ScanState, (character: string) => Step> = {
  data: (character) => ({ next: character === "<" ? "tagOpen" : "data" }),
  tagOpen: (character) => {
    if (isLetter(character)) return { next: "tagName" };
    if (character === "/") return { next: "endTagOpen" };
    return { next: character === "<" ? "tagOpen" : "data" };
  },
  endTagOpen: (character) => ({
    next: isLetter(character) ? "tagName" : "data",
  }),
  tagName: (character) => {
    if (isSpace(character)) return { next: "beforeName" };
    if (character === "/") return { next: "selfClosing" };
    return { next: character === ">" ? "data" : "tagName" };
  },
  beforeName: (character) => {
    if (isSpace(character)) return { next: "beforeName" };
    if (character === "/" || character === ">")
      return { next: "afterName", again: true };
    return { next: "name", starts: true };
  },
  name: (character) => {
    if (isSpace(character) || character === "/" || character === ">") {
      return { next: "afterName", again: true };
    }
    return { next: character === "=" ? "beforeValue" : "name" };
  },
  afterName: (character) => {
    if (isSpace(character)) return { next: "afterName" };
    if (character === "/") return { next: "selfClosing" };
    if (character === "=") return { next: "beforeValue" };
    if (character === ">") return { next: "data" };
    return { next: "name", starts: true };
  },
  beforeValue: (character) => {
    if (isSpace(character)) return { next: "beforeValue" };
    if (character === '"') return { next: "doubleQuoted" };
    if (character === "'") return { next: "singleQuoted" };
    if (character === ">") return { next: "data" };
    return { next: "unquoted" };
  },
  doubleQuoted: (character) => ({
    next: character === '"' ? "afterQuoted" : "doubleQuoted",
  }),
  singleQuoted: (character) => ({
    next: character === "'" ? "afterQuoted" : "singleQuoted",
  }),
  unquoted: (character) => {
    if (isSpace(character)) return { next: "beforeName" };
    return { next: character === ">" ? "data" : "unquoted" };
  },
  afterQuoted: (character) => {
    if (isSpace(character)) return { next: "beforeName" };
    if (character === "/") return { next: "selfClosing" };
    if (character === ">") return { next: "data" };
    return { next: "beforeName", again: true };
  },
  selfClosing: (character) =>
    character === ">" ? { next: "data" } : { next: "beforeName", again: true },
};

/** Every state, in a fixed order, so a run can be kept in an array slot. */
const STATES: readonly ScanState[] = [
  "data",
  "tagOpen",
  "endTagOpen",
  "tagName",
  "beforeName",
  "name",
  "afterName",
  "beforeValue",
  "doubleQuoted",
  "singleQuoted",
  "unquoted",
  "afterQuoted",
  "selfClosing",
];
const DATA_SLOT = STATES.indexOf("data");
const DATA_BIT = 1 << DATA_SLOT;

/** One character of each class {@link STEPS} tells apart; every other character reads as the last, `-`. */
const CLASS_SAMPLES = [" ", "a", "<", "/", ">", "=", '"', "'", "-"];
const OTHER_CLASS = CLASS_SAMPLES.length - 1;

/** The class of each ASCII code unit, by its code; any other code unit is {@link OTHER_CLASS}. */
const ASCII_CLASSES = Uint8Array.from({ length: 128 }, (_, code) => {
  const character = String.fromCharCode(code);
  if (isSpace(character)) return 0;
  if (isLetter(character)) return 1;
  const sample = CLASS_SAMPLES.indexOf(character);
  return sample === -1 ? OTHER_CLASS : sample;
});

/**
 * {@link STEPS} for each state and class, in one cell per pair: the state a
 * run goes to, again read once when a step says so, whether the step starts
 * an attribute, and whether it opens a tag, which starts its count over.
 */
const CELLS = STATES.flatMap((state) =>
  CLASS_SAMPLES.map((character) => {
    const first = STEPS[state](character);
    const step = first.again === true ? STEPS[first.next](character) : first;
    return {
      next: STATES.indexOf(step.next),
      starts: step.starts === true ? 1 : 0,
      opens: step.next === "tagName" && state !== "tagName",
    };
  }),
);
const NEXT_SLOTS = Int8Array.from(CELLS, (cell) => cell.next);
const STARTS = Uint8Array.from(CELLS, (cell) => cell.starts);
const OPENS = Uint8Array.from(CELLS, (cell) => (cell.opens ? 1 : 0));

/**
 * Whether a tag of `markup` may hold more than `limit` attributes, read in one
 * pass as the HTML tokenizer reads attributes. parse5 checks each attribute
 * against the ones before it, so its time on one tag grows with the square of
 * its attributes; this bounds them before it parses.
 *
 * The scan cannot know where comments, raw text or CDATA end the way the
 * parser does, so it does not try: it keeps one run per tokenizer state, and
 * always one more in the data state, so every `<` and letter starts a tag run
 * whatever the other runs read. Runs in the same state read the rest alike, so
 * they merge, keeping the higher count. The answer is an upper bound on any
 * tag parse5 reads, in time linear in `markup` (at most one run per state).
 */
export function moreAttributesThan(markup: string, limit: number): boolean {
  let runs = new Int32Array(STATES.length);
  let next = new Int32Array(STATES.length);
  let live = 0;
  for (let at = 0; at < markup.length; at += 1) {
    const characterClass = ASCII_CLASSES[markup.charCodeAt(at)] ?? OTHER_CLASS;
    if ((live & DATA_BIT) === 0) runs[DATA_SLOT] = 0;
    live |= DATA_BIT;
    let nextLive = 0;
    for (let rest = live; rest !== 0; rest &= rest - 1) {
      const slot = 31 - Math.clz32(rest & -rest);
      const cell = slot * CLASS_SAMPLES.length + characterClass;
      const counted =
        OPENS[cell] === 1 ? 0 : (runs[slot] ?? 0) + (STARTS[cell] ?? 0);
      if (counted > limit) return true;
      const target = NEXT_SLOTS[cell] ?? DATA_SLOT;
      const bit = 1 << target;
      next[target] =
        (nextLive & bit) === 0 ? counted : Math.max(next[target] ?? 0, counted);
      nextLive |= bit;
    }
    [runs, next] = [next, runs];
    live = nextLive;
  }
  return false;
}
