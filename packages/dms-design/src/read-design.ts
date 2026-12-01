import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DesignError } from "./design-error";
import { throwIssues } from "./issues";
import {
  type DesignEnvelope,
  envelopeSchema,
  THEME_FILE,
  VISION_MAX_LENGTH,
} from "./envelope";
import { parseJson } from "./json";
import { readResolver, type TokenLayer } from "./resolver-document";
import { readText, schemaIssues, type SourceFiles } from "./source-files";

/**
 * Reads a file of a design directory by its path relative to that directory:
 * its text, or undefined when it does not exist.
 */
export type DesignReader = (file: string) => string | undefined;

/** One design system as read from its directory: the DMS default, or a project's `design/` laid over it. */
export interface DesignSource {
  /** Every file read, relative to the design directory, `theme.json` first. */
  readonly files: readonly string[];
  readonly envelope: DesignEnvelope;
  /** The text of the vision file, when `theme.json` names one. */
  readonly vision: string | undefined;
  /** The token sources of the resolver, in resolution order; empty without a resolver. */
  readonly layers: readonly TokenLayer[];
}

function readVision(source: SourceFiles, file: string): string | undefined {
  const text = readText(source, file);
  if (text !== undefined && text.length > VISION_MAX_LENGTH) {
    source.issues.push({
      file,
      message: `holds ${text.length} characters: a vision holds ${VISION_MAX_LENGTH} at most`,
    });
  }
  return text;
}

/**
 * Parses the design system whose files `read` returns: `theme.json`, then the
 * vision and the DTCG resolver document it names, then the token files the
 * resolver references. Returns undefined when there is no `theme.json`, and
 * throws a {@link DesignError} listing every problem otherwise.
 */
export function parseDesign(read: DesignReader): DesignSource | undefined {
  const theme = read(THEME_FILE);
  if (theme === undefined) return undefined;
  const source: SourceFiles = { read, issues: [], files: [THEME_FILE] };
  const json = parseJson(theme);
  if (json instanceof Error) {
    throw new DesignError([
      { file: THEME_FILE, message: `is not valid JSON: ${json.message}` },
    ]);
  }
  const parsed = envelopeSchema.safeParse(json);
  if (!parsed.success)
    throw new DesignError(schemaIssues(THEME_FILE, parsed.error));
  const envelope = parsed.data;
  const vision =
    envelope.vision === undefined
      ? undefined
      : readVision(source, envelope.vision);
  const layers =
    envelope.resolver === undefined
      ? []
      : readResolver(source, envelope.resolver);
  throwIssues(source.issues);
  return { files: source.files, envelope, vision, layers };
}

/** Reads the design system in `directory` with {@link parseDesign}: undefined when it holds no `theme.json`. */
export function readDesign(directory: string): DesignSource | undefined {
  return parseDesign((file) => {
    const path = join(directory, file);
    return existsSync(path) ? readFileSync(path, "utf8") : undefined;
  });
}
