import { parseEnv } from "node:util";

/** A name `.env` can assign, as Node's `loadEnvFile` and dotenv read one. */
export const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ASSIGNMENT = /^[ \t]*(?:export[ \t]+)?([^\s=#][^=\n]*?)[ \t]*=[ \t]*/;
const QUOTES = new Set(['"', "'", "`"]);
const LITERAL_QUOTES = ["'", "`"];
/** The escapes a value in double quotes loses to a line end: Node reads the first, dotenv both. */
const LINE_ESCAPE = /\\[nr]/;
const CARRIAGE_RETURN = "\r";

/** A variable and the lines that assign it, from its first character to its last line's end. */
export interface EnvAssignment {
  name: string;
  start: number;
  end: number;
}

function lineEnd(text: string, from: number): number {
  const newline = text.indexOf("\n", from);
  return newline === -1 ? text.length : newline;
}

/** The end of the value that starts at `from`: a quoted one runs on until its closing quote. */
function valueEnd(text: string, from: number): number {
  const quote = text[from];
  const closing =
    quote !== undefined && QUOTES.has(quote)
      ? text.indexOf(quote, from + 1)
      : -1;
  return lineEnd(text, Math.max(from, closing));
}

/** Every assignment of `.env` text in order; a line inside a quoted value is part of that value. */
export function envAssignments(text: string): EnvAssignment[] {
  const assignments: EnvAssignment[] = [];
  let start = 0;
  while (start < text.length) {
    let end = lineEnd(text, start);
    const match = ASSIGNMENT.exec(text.slice(start, end));
    if (match?.[1]) {
      end = valueEnd(text, start + match[0].length);
      assignments.push({ name: match[1], start, end });
    }
    start = end + 1;
  }
  return assignments;
}

/** Whether `.env` text assigns `name`, an empty value included. */
export function assignsVariable(text: string, name: string): boolean {
  return envAssignments(text).some((each) => each.name === name);
}

/** The value `.env` text gives `name`, as Node's `loadEnvFile` reads it. */
export function envValue(text: string, name: string): string | undefined {
  const values = parseEnv(text);
  return Object.hasOwn(values, name) ? values[name] : undefined;
}

/**
 * The line that gives `name` a value with no quote and no line end, as Node and dotenv read it back:
 * double quotes, or others when the value holds `\n` or `\r`, which double quotes turn into a line
 * end. Nothing when the value holds each of the others too.
 */
export function envLine(name: string, value: string): string | undefined {
  const quote = LINE_ESCAPE.test(value)
    ? LITERAL_QUOTES.find((literal) => !value.includes(literal))
    : '"';
  return quote && `${name}=${quote}${value}${quote}`;
}

/** The `.env` text with every assignment of `name` replaced by `line`, or `line` added at the end. */
export function withEnvLine(text: string, name: string, line: string): string {
  const replaced = envAssignments(text).filter((each) => each.name === name);
  if (replaced.length === 0) {
    const separator = text === "" || text.endsWith("\n") ? "" : "\n";
    return `${text}${separator}${line}\n`;
  }
  return replaced.reduceRight((current, { start, end }) => {
    const lineEnds =
      current[end - 1] === CARRIAGE_RETURN ? CARRIAGE_RETURN : "";
    return `${current.slice(0, start)}${line}${lineEnds}${current.slice(end)}`;
  }, text);
}

/** The `.env` text without the lines assigning `name`. */
export function withoutEnvLine(text: string, name: string): string {
  return envAssignments(text)
    .filter((each) => each.name === name)
    .reduceRight(
      (current, { start, end }) =>
        current.slice(0, start) + current.slice(end + 1),
      text,
    );
}
