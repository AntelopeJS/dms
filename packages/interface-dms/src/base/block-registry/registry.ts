import type { z } from "zod";
import {
  cloneDefault,
  collectDefaults,
  describeOptions,
} from "./internal/describe";
import type { BlockTypeDefinition, BlockTypeDescriptor } from "./types";
import { isObject } from "../../utils/internal/type-check";

const DEFINITIONS = new Map<string, BlockTypeDefinition>();
const DESCRIPTORS = new Map<string, BlockTypeDescriptor>();

/**
 * Declare a block type so builder tooling can list, describe and validate it.
 * Called once per factory, next to the factory itself.
 *
 * A second registration under a name already taken replaces the first, which
 * would let a third-party module quietly stand in for a core block. It is
 * allowed, because a module reloaded in development re-runs its registrations,
 * but it is reported so the collision is not silent.
 */
export function RegisterBlockType(definition: BlockTypeDefinition): void {
  const previous = DEFINITIONS.get(definition.type);
  if (previous && previous !== definition) {
    console.warn(
      `[dms-base] block type "${definition.type}" is registered again and the previous declaration is replaced`,
    );
  }
  DEFINITIONS.set(definition.type, definition);
  DESCRIPTORS.delete(definition.type);
}

function describe(definition: BlockTypeDefinition): BlockTypeDescriptor {
  const { schema, childMeta, ...rest } = definition;
  const config = describeOptions(schema);
  const descriptor: BlockTypeDescriptor = {
    ...rest,
    config,
    defaults: cloneDefault(collectDefaults(config)),
  };
  if (childMeta) descriptor.childMeta = describeOptions(childMeta);
  return descriptor;
}

/**
 * Descriptors are cached and shared, so they are frozen: a consumer that
 * normalised one in place would otherwise corrupt every later read.
 *
 * Defaults are cloned rather than frozen in place: zod hands back the very
 * object passed to `.default()` on every parse, so freezing it would make that
 * shared instance unwritable for every other consumer of the schema.
 */
function deepFreeze<T>(value: T): T {
  if (!isObject(value) || value === null || Object.isFrozen(value)) {
    return value;
  }
  for (const entry of Object.values(value)) {
    deepFreeze(entry);
  }
  return Object.freeze(value);
}

function descriptorOf(definition: BlockTypeDefinition): BlockTypeDescriptor {
  const cached = DESCRIPTORS.get(definition.type);
  if (cached) {
    return cached;
  }
  const descriptor = deepFreeze(describe(definition));
  DESCRIPTORS.set(definition.type, descriptor);
  return descriptor;
}

/** Every declared block type, described and JSON-serializable. */
export function ListBlockTypes(): BlockTypeDescriptor[] {
  return Array.from(DEFINITIONS.values()).map(descriptorOf);
}

/** One declared block type, or `undefined` when the type is unknown. */
export function GetBlockType(type: string): BlockTypeDescriptor | undefined {
  const definition = DEFINITIONS.get(type);
  return definition ? descriptorOf(definition) : undefined;
}

/** The raw options schema of a block type, for callers that hold zod. */
export function GetBlockSchema(type: string): z.ZodType | undefined {
  return DEFINITIONS.get(type)?.schema;
}

/** RFC 6901: the root is the empty string, and `~` and `/` are escaped. */
function jsonPointer(path: PropertyKey[]): string {
  if (path.length === 0) {
    return "";
  }
  const escaped = path.map((segment) =>
    String(segment).replaceAll("~", "~0").replaceAll("/", "~1"),
  );
  return `/${escaped.join("/")}`;
}

/** A validation failure, addressed by a JSON pointer into the options object. */
export interface BlockOptionIssue {
  /** `""` for the whole object, or when the block type is unknown. */
  pointer: string;
  message: string;
  /** The zod issue behind the message, with its code and params; absent for an issue the registry raises itself. */
  zodIssue?: z.core.$ZodIssue;
}

/** The options satisfy the block type's schema. */
export interface BlockValidationOk {
  valid: true;
}

/** The options break the block type's schema, at each of `issues`. */
export interface BlockValidationFailed {
  valid: false;
  issues: BlockOptionIssue[];
}

/** What {@link ValidateBlockOptions} answers. */
export type BlockValidation = BlockValidationOk | BlockValidationFailed;

const isUnset = (options: unknown): options is null | undefined =>
  options === null || options === undefined;

/**
 * Validate a block's options against its declared schema.
 *
 * A registered type that declares no schema validates: the caller cannot do
 * better than the declaration allows. A type that is not registered at all is
 * refused — the registry knows it is unknown, and answering "valid" to a
 * misspelled block type would send the caller on to write it.
 */
export function ValidateBlockOptions(
  type: string,
  options: unknown,
): BlockValidation {
  if (!DEFINITIONS.has(type)) {
    return {
      valid: false,
      issues: [{ pointer: "", message: `unknown block type "${type}"` }],
    };
  }
  const schema = GetBlockSchema(type);
  if (!schema) {
    return { valid: true };
  }
  const result = isUnset(options)
    ? schema.safeParse({})
    : schema.safeParse(options);
  if (result.success) {
    return { valid: true };
  }
  return {
    valid: false,
    issues: result.error.issues.map((issue) => ({
      pointer: jsonPointer(issue.path),
      message: issue.message,
      zodIssue: issue,
    })),
  };
}
