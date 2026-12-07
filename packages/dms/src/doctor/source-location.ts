import { readFileSync } from "node:fs";
import { Session } from "node:inspector";
import { SourceMap } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Class } from "@antelopejs/interface-core/decorators";
import { z } from "zod";

/** A declaration's file, relative to the project root, and its 1-based line. */
export interface SourcePosition {
  file: string;
  line: number;
}

/**
 * Where the inspector found a declaration: the compiled script that holds it,
 * and its TypeScript position when a source map maps it back.
 */
export interface Located {
  /** Absolute path of the compiled script. */
  scriptPath: string;
  position?: SourcePosition;
}

const MAX_PROXY_DEPTH = 8;
const GLOBAL_PREFIX = "__dmsDoctorLocate";
const LOCATION_PROPERTY = "[[FunctionLocation]]";
const TARGET_PROPERTY = "[[Target]]";

const RemoteObject = z.object({
  objectId: z.string().optional(),
});

const EvaluateAnswer = z.object({ result: RemoteObject });
const EmptyAnswer = z.object({});

const InternalProperty = z.object({
  name: z.string(),
  value: z
    .object({
      objectId: z.string().optional(),
      value: z
        .object({
          scriptId: z.string(),
          lineNumber: z.number(),
          columnNumber: z.number(),
        })
        .optional(),
    })
    .optional(),
});

const PropertiesAnswer = z.object({
  internalProperties: z.array(InternalProperty).optional(),
});

/** Where a function was compiled: the script it came from, 0-based. */
interface RawLocation {
  scriptId: string;
  lineNumber: number;
  columnNumber: number;
}

interface ScriptInfo {
  url: string;
  sourceMapUrl: string;
}

/** A callable the doctor maps to its declaration: a method, a class, a proxy of one. */
export type Locatable = Class | ((...args: never[]) => void);

const ScriptParsed = z.object({
  scriptId: z.string(),
  url: z.string(),
  sourceMapURL: z.string().optional(),
});

/**
 * Runs the inspector calls one session makes. `session.post` answers its
 * callback in the same tick for an in-process session, so each call is read
 * back at once; a call that did not answer throws.
 */
class InProcessInspector {
  private readonly session = new Session();
  readonly scripts = new Map<string, ScriptInfo>();

  constructor() {
    this.session.connect();
    this.session.on("Debugger.scriptParsed", (message) => {
      const parsed = ScriptParsed.safeParse(message.params);
      if (!parsed.success) return;
      this.scripts.set(parsed.data.scriptId, {
        url: parsed.data.url,
        sourceMapUrl: parsed.data.sourceMapURL ?? "",
      });
    });
    this.call("Debugger.enable", EmptyAnswer);
  }

  call<Answer>(
    method: string,
    schema: z.ZodType<Answer>,
    params?: Record<string, string | boolean>,
  ): Answer {
    let answered = false;
    let answer: Answer | undefined;
    this.session.post(method, params, (error, result) => {
      answered = true;
      if (error) throw error;
      answer = schema.parse(result);
    });
    if (!answered || answer === undefined) {
      throw new Error(`The inspector did not answer ${method}.`);
    }
    return answer;
  }

  close(): void {
    try {
      this.call("Debugger.disable", EmptyAnswer);
    } finally {
      this.session.disconnect();
    }
  }
}

function locationOf(
  inspector: InProcessInspector,
  objectId: string,
  depth: number,
): RawLocation | undefined {
  const properties = inspector.call("Runtime.getProperties", PropertiesAnswer, {
    objectId,
    ownProperties: true,
  });
  const internal = properties.internalProperties ?? [];
  const location = internal.find(({ name }) => name === LOCATION_PROPERTY);
  if (location?.value?.value) return location.value.value;
  const target = internal.find(({ name }) => name === TARGET_PROPERTY);
  const targetId = target?.value?.objectId;
  if (targetId === undefined || depth >= MAX_PROXY_DEPTH) return undefined;
  return locationOf(inspector, targetId, depth + 1);
}

function rawLocationOf(
  inspector: InProcessInspector,
  target: Locatable,
  index: number,
): RawLocation | undefined {
  const name = `${GLOBAL_PREFIX}${index}`;
  Object.defineProperty(globalThis, name, {
    value: target,
    configurable: true,
  });
  try {
    const { result } = inspector.call("Runtime.evaluate", EvaluateAnswer, {
      expression: `globalThis.${name}`,
    });
    return result.objectId === undefined
      ? undefined
      : locationOf(inspector, result.objectId, 0);
  } finally {
    Reflect.deleteProperty(globalThis, name);
  }
}

const MappedEntry = z.object({
  originalSource: z.string(),
  originalLine: z.number(),
});

const SourceMapPayload = z.object({
  version: z.number(),
  sources: z.array(z.string()),
  names: z.array(z.string()),
  mappings: z.string(),
  file: z.string().default(""),
  sourceRoot: z.string().default(""),
  sourcesContent: z
    .array(z.string().nullable())
    .default([])
    .transform((contents) => contents.map((content) => content ?? "")),
});

function readSourceMap(script: ScriptInfo): SourceMap | undefined {
  if (!script.url.startsWith("file:") || script.sourceMapUrl === "") {
    return undefined;
  }
  const scriptPath = fileURLToPath(script.url);
  const mapPath = path.resolve(path.dirname(scriptPath), script.sourceMapUrl);
  try {
    const payload = SourceMapPayload.parse(
      JSON.parse(readFileSync(mapPath, "utf8")),
    );
    return new SourceMap(payload);
  } catch {
    return undefined;
  }
}

function position(
  script: ScriptInfo,
  location: RawLocation,
  maps: Map<string, SourceMap | undefined>,
  projectPath: string,
): SourcePosition | undefined {
  if (!maps.has(script.url)) maps.set(script.url, readSourceMap(script));
  const entry = MappedEntry.safeParse(
    maps.get(script.url)?.findEntry(location.lineNumber, location.columnNumber),
  );
  if (!entry.success) return undefined;
  const { originalSource, originalLine } = entry.data;
  const source = originalSource.startsWith("file:")
    ? fileURLToPath(originalSource)
    : path.resolve(path.dirname(fileURLToPath(script.url)), originalSource);
  return {
    file: path.relative(projectPath, source).split(path.sep).join("/"),
    line: originalLine + 1,
  };
}

/**
 * Maps functions and classes to the TypeScript line that declares them,
 * through an in-process inspector session and the source maps next to the
 * compiled scripts. A target the inspector cannot place answers `undefined`,
 * and one whose script has no source map answers its script without a
 * position; nothing here throws for either.
 *
 * @param targets Functions, classes, or proxies of either
 * @param projectPath Root the returned files are relative to
 */
export function locateDeclarations(
  targets: readonly Locatable[],
  projectPath: string,
): (Located | undefined)[] {
  if (targets.length === 0) return [];
  let inspector: InProcessInspector;
  try {
    inspector = new InProcessInspector();
  } catch {
    return targets.map(() => undefined);
  }
  const maps = new Map<string, SourceMap | undefined>();
  try {
    return targets.map((target, index) => {
      try {
        const raw = rawLocationOf(inspector, target, index);
        const script = raw && inspector.scripts.get(raw.scriptId);
        if (!raw || !script?.url.startsWith("file:")) return undefined;
        return {
          scriptPath: fileURLToPath(script.url),
          position: position(script, raw, maps, projectPath),
        };
      } catch {
        return undefined;
      }
    });
  } finally {
    inspector.close();
  }
}
