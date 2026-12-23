import { isString } from "../../../../dms-core/app/utils/type-check";
import { isOptionalString, isRecord } from "./recordGuards";

/** Why the built page of a mockup page cannot be read now: the builder is off, has no such page, or cannot read its file. */
export type MockupBuiltUnreadableReason =
  "builder_off" | "not_found" | "unreadable";

/** A block of a mockup page that its built page does not hold as it is: syncing the page loses it. */
export interface MockupLocalBlock {
  /** `added`: the built page has no such block; `changed`: it holds it otherwise. */
  change: "added" | "changed";
  /** The node's JSON pointer in `spec.json`. */
  pointer: string;
  type?: string;
  id?: string;
}

/** A block of a built page that its mockup page no longer holds: a build removes it. */
export interface MockupRemovedBlock {
  id: string;
  type?: string;
  /** The title it is built with. */
  title?: string;
}

/** What a page shows of itself above its blocks. */
export type MockupPageDetail = "title" | "icon" | "description";

/**
 * How a mockup page stands against the page the app built that it copies
 * (`copy`) or extends (`extension`), as the server reads it. A page related
 * to none has no relation.
 */
export interface MockupBuiltRelation {
  kind: "copy" | "extension";
  ref?: string;
  recorded?: string;
  /** When the recorded version was recorded or last changed, ISO 8601. */
  recordedAt?: string;
  current?: string;
  /** The built page moved past the version the mockup records. */
  builtChanged: boolean;
  /** The mockup changed or extended the page. */
  editedLocally: boolean;
  /** The blocks a sync loses, in spec order. */
  localBlocks: MockupLocalBlock[];
  /** The blocks the mockup removed; absent when there is none, for an extension, and once the built page changed. */
  removedBlocks?: MockupRemovedBlock[];
  /** What the mockup changed of the page beside its blocks; absent when nothing, for an extension, and once the built page changed. */
  changedDetails?: MockupPageDetail[];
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

const PAGE_DETAILS: readonly string[] = [
  "title",
  "icon",
  "description",
] satisfies MockupPageDetail[];

/** Whether `value` is absent or a list whose every entry is `isEntry`. */
function isOptionalList(
  value: Parameters<typeof isRecord>[0],
  isEntry: (entry: Parameters<typeof isRecord>[0]) => boolean,
): boolean {
  return value === undefined || (Array.isArray(value) && value.every(isEntry));
}

function isRemovedBlock(value: Parameters<typeof isRecord>[0]): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isOptionalString(value.type) &&
    isOptionalString(value.title)
  );
}

function isPageDetail(value: Parameters<typeof isRecord>[0]): boolean {
  return isString(value) && PAGE_DETAILS.includes(value);
}

function isLocalBlock(value: Parameters<typeof isRecord>[0]): boolean {
  return (
    isRecord(value) &&
    (value.change === "added" || value.change === "changed") &&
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
    isOptionalString(value.recordedAt) &&
    isOptionalString(value.current) &&
    typeof value.builtChanged === "boolean" &&
    typeof value.editedLocally === "boolean" &&
    Array.isArray(value.localBlocks) &&
    value.localBlocks.every(isLocalBlock) &&
    isOptionalList(value.removedBlocks, isRemovedBlock) &&
    isOptionalList(value.changedDetails, isPageDetail) &&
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

/** What a build finds of a mockup page: no built page to update, or how the page stands against its built page. */
export type MockupBuiltStatus =
  | "to_create"
  | "edited_locally"
  | "built_changed"
  | "both_changed"
  | "unreachable"
  | "matches";

/** The status of a page related to a built page. */
type MockupRelatedStatus = Exclude<MockupBuiltStatus, "to_create">;

/** What a page a build handles shows of it: its status, and the relation the status is read from. */
export type MockupPageBuild =
  | { status: "to_create"; relation?: undefined }
  | { status: MockupRelatedStatus; relation: MockupBuiltRelation };

/** How a status is drawn: its icon, the class that colours the icon alone, and the ones of the diagram's badge and outline. */
interface BuiltStatusLook {
  icon: string;
  text: string;
  badge: string;
  outline: string;
}

/**
 * The one look of each status, wherever the Studio shows it: no two share an
 * icon, so the colour is never the only sign. A page that matches its built
 * page is drawn in neutral, so only the pages to act on stand out.
 */
export const BUILT_STATUS_LOOK: Readonly<
  Record<MockupBuiltStatus, BuiltStatusLook>
> = {
  to_create: {
    icon: "i-ph-plus-bold",
    text: "text-success",
    badge: "bg-success text-inverted",
    outline: "border-success",
  },
  edited_locally: {
    icon: "i-ph-pencil-simple-fill",
    text: "text-info",
    badge: "bg-info text-inverted",
    outline: "border-info",
  },
  built_changed: {
    icon: "i-ph-arrow-down-bold",
    text: "text-warning",
    badge: "bg-warning text-inverted",
    outline: "border-warning",
  },
  both_changed: {
    icon: "i-ph-warning-fill",
    text: "text-error",
    badge: "bg-error text-inverted",
    outline: "border-error",
  },
  unreachable: {
    icon: "i-ph-info-bold",
    text: "text-muted",
    badge: "bg-default text-muted border-thin border-dashed border-inverted/50",
    outline: "border-dashed border-inverted/50",
  },
  matches: {
    icon: "i-ph-check-bold",
    text: "text-dimmed",
    badge: "bg-default text-muted border-thin border-default",
    outline: "border-default",
  },
};

/** Lets the tooltip of a status wrap: it says a sentence or two. */
export const BUILT_TIP_UI = {
  content: "h-auto max-w-72 py-1.5",
  text: "text-pretty whitespace-normal",
} as const;

/** The statuses in the order the top bar counts them: what a build writes first, then what to settle before it. */
export const BUILT_STATUSES: readonly MockupBuiltStatus[] = [
  "to_create",
  "edited_locally",
  "built_changed",
  "both_changed",
  "unreachable",
  "matches",
];

/** The status of a page against its built page: unreadable first, then which side changed. */
export function builtStatus(
  relation: MockupBuiltRelation,
): MockupRelatedStatus {
  if (relation.unreadable) return "unreachable";
  if (relation.builtChanged && relation.editedLocally) return "both_changed";
  if (relation.builtChanged) return "built_changed";
  return relation.editedLocally ? "edited_locally" : "matches";
}

export function pageBuildOf(
  relation: MockupBuiltRelation | undefined,
): MockupPageBuild {
  return relation
    ? { status: builtStatus(relation), relation }
    : { status: "to_create" };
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
