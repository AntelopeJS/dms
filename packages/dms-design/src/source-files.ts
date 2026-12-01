import type { z } from "zod";
import type { DesignIssue } from "./design-error";
import { type JsonValue, parseJson } from "./json";
import type { DesignReader } from "./read-design";

/** The files read while parsing one design system, and the problems found. */
export interface SourceFiles {
  readonly read: DesignReader;
  readonly issues: DesignIssue[];
  /** Each file read, once, in reading order. */
  readonly files: string[];
}

/** The text of `file`, or undefined after reporting that it is missing. */
export function readText(
  source: SourceFiles,
  file: string,
): string | undefined {
  const text = source.read(file);
  if (text === undefined) {
    source.issues.push({ file, message: "does not exist" });
    return undefined;
  }
  if (!source.files.includes(file)) source.files.push(file);
  return text;
}

/** The JSON data of `file`, or undefined after reporting why it has none. */
export function readJson(
  source: SourceFiles,
  file: string,
): JsonValue | undefined {
  const text = readText(source, file);
  if (text === undefined) return undefined;
  const json = parseJson(text);
  if (json instanceof Error) {
    source.issues.push({ file, message: `is not valid JSON: ${json.message}` });
    return undefined;
  }
  return json;
}

function issueAt(
  file: string,
  path: readonly PropertyKey[],
  message: string,
): DesignIssue {
  return path.length === 0
    ? { file, message }
    : { file, path: path.map(String).join("."), message };
}

/** The problems of a schema parse of `file`, each at its JSON path; an unknown key at its own path. */
export function schemaIssues(file: string, error: z.ZodError): DesignIssue[] {
  return error.issues.flatMap((issue) =>
    issue.code === "unrecognized_keys"
      ? issue.keys.map((key) =>
          issueAt(file, [...issue.path, key], "is not a known field"),
        )
      : [issueAt(file, issue.path, issue.message)],
  );
}
