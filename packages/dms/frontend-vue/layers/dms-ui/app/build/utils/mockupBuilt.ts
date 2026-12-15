import { isString } from "../../../../dms-core/app/utils/type-check";
import { isOptionalString, isRecord } from "./recordGuards";

/** Why the built page of a mockup page cannot be read now: the builder is off, has no such page, or cannot read its file. */
export type MockupBuiltUnreadableReason =
  "builder_off" | "not_found" | "unreadable";

/** A block of a mockup page that its built page does not hold as it is: syncing the page loses it. */
export interface MockupLocalBlock {
  /** The node's JSON pointer in `spec.json`. */
  pointer: string;
  type?: string;
  id?: string;
}

/**
 * How a mockup page stands against the page the app built that it copies
 * (`copy`) or extends (`extension`), as the server reads it. A page related
 * to none has no relation.
 */
export interface MockupBuiltRelation {
  kind: "copy" | "extension";
  ref?: string;
  recorded?: string;
  current?: string;
  /** The built page moved past the version the mockup records. */
  builtChanged: boolean;
  /** The mockup changed or extended the page. */
  editedLocally: boolean;
  /** The blocks a sync loses, in spec order. */
  localBlocks: MockupLocalBlock[];
  /** Set while the built page cannot be read: the page cannot be synced then. */
  unreadable?: { reason: MockupBuiltUnreadableReason; message: string };
}

/** A page of a mockup related to a built page, as the Mockups page lists it. */
export interface MockupRelatedPage {
  id: string;
  title: string;
  built: MockupBuiltRelation;
}

const UNREADABLE_REASONS: readonly string[] = [
  "builder_off",
  "not_found",
  "unreadable",
];

function isLocalBlock(value: Parameters<typeof isRecord>[0]): boolean {
  return (
    isRecord(value) &&
    isString(value.pointer) &&
    isOptionalString(value.type) &&
    isOptionalString(value.id)
  );
}

function isUnreadable(value: Parameters<typeof isRecord>[0]): boolean {
  return (
    value === undefined ||
    (isRecord(value) &&
      isString(value.reason) &&
      UNREADABLE_REASONS.includes(value.reason) &&
      isString(value.message))
  );
}

/** Whether `value` is a relation to a built page, every field and local block of it checked. */
export function isBuiltRelation(
  value: Parameters<typeof isRecord>[0],
): value is MockupBuiltRelation {
  return (
    isRecord(value) &&
    (value.kind === "copy" || value.kind === "extension") &&
    isOptionalString(value.ref) &&
    isOptionalString(value.recorded) &&
    isOptionalString(value.current) &&
    typeof value.builtChanged === "boolean" &&
    typeof value.editedLocally === "boolean" &&
    Array.isArray(value.localBlocks) &&
    value.localBlocks.every(isLocalBlock) &&
    isUnreadable(value.unreadable)
  );
}

/** Whether `value` is a related page of a summary, its relation checked. */
export function isRelatedPage(
  value: Parameters<typeof isRecord>[0],
): value is MockupRelatedPage {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isBuiltRelation(value.built)
  );
}

/**
 * Why the page differs from its built page, as the warning badge's tooltip
 * says it, under `dms.mockup`: changed in the mockup, the built page changed,
 * or both. Undefined when it does not differ, and the badge does not show.
 */
export function builtDifferenceKey(
  relation: MockupBuiltRelation | undefined,
): string | undefined {
  if (!relation) return undefined;
  if (relation.editedLocally && relation.builtChanged)
    return "built_cause_both";
  if (relation.editedLocally) return "built_cause_edited";
  return relation.builtChanged ? "built_cause_built" : undefined;
}

/** How a mockup page stands against its built page, as the top bar's sync button and the Pages tab's dot show it. */
export type MockupBuiltStatus =
  | "matches"
  | "built_changed"
  | "edited_locally"
  | "both_changed"
  | "unreachable";

/** The colour of each status, read by the top bar's sync button and the Pages tab's dot alike: its tone, and the class that paints the dot. */
export const BUILT_STATUS_TONE: Record<
  MockupBuiltStatus,
  { tone: "success" | "warning" | "info" | "neutral"; dot: string }
> = {
  matches: { tone: "success", dot: "bg-success" },
  built_changed: { tone: "warning", dot: "bg-warning" },
  edited_locally: { tone: "info", dot: "bg-info" },
  both_changed: { tone: "warning", dot: "bg-warning" },
  unreachable: { tone: "neutral", dot: "bg-accented" },
};

/** The status of a page against its built page: unreadable first, then which side changed. */
export function builtStatus(relation: MockupBuiltRelation): MockupBuiltStatus {
  if (relation.unreadable) return "unreachable";
  if (relation.builtChanged && relation.editedLocally) return "both_changed";
  if (relation.builtChanged) return "built_changed";
  return relation.editedLocally ? "edited_locally" : "matches";
}

/**
 * Why Sync from build is disabled on the page, under `dms.mockup`, or
 * undefined when it can run. The action shows on every related page; it is
 * disabled, with this reason, while the built page cannot be read.
 */
export function syncBlockedKey(
  relation: MockupBuiltRelation,
): string | undefined {
  return relation.unreadable
    ? `resync_blocked_${relation.unreadable.reason}`
    : undefined;
}

/** The label a local block is listed under in the sync's confirmation: its type, then its id. */
export function localBlockLabel(block: MockupLocalBlock): string {
  return [block.type, block.id].filter(isString).join(" · ") || block.pointer;
}
