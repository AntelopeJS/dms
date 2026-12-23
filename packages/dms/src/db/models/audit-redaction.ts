import type { JsonValue } from "@antelopejs/interface-dms/json";
import type { AuditPrincipal } from "@antelopejs/interface-dms/internal/audit-principal";
import {
  isPlainObject,
  isString,
} from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import type { AuditEventRow } from "../tables";

/** What an erased member's events name instead of them. */
export const ERASED_AUDIT_ACTOR_ID = "erased-member";

/** A name the deleted member went by. */
export interface ErasedName {
  value: string;
  /** Another account goes by it too, so alone it does not tell whom it means. */
  shared: boolean;
}

/**
 * The request principal of a deletion: the member as erased, and whose
 * deletion it is, so the audit observer records nothing that names them.
 */
export interface ErasedMemberPrincipal {
  erasedUserId: string;
}

/** The member the call chain of `principal` deletes, when it deletes one. */
export function erasedUserOf(
  principal: AuditPrincipal & Partial<ErasedMemberPrincipal>,
): string | undefined {
  return principal.erasedUserId;
}

/** What names a deleted member in the values of an audit event. */
export interface ErasedMember {
  userId: string;
  emails: string[];
  names: ErasedName[];
}

/** The fields of an event that hold what was written, which may name anyone. */
export const AUDIT_VALUE_FIELDS = [
  "recordId",
  "before",
  "after",
  "recordLabel",
  "page",
] as const;

export type AuditValues = Pick<
  AuditEventRow,
  (typeof AUDIT_VALUE_FIELDS)[number]
>;

/** A name of one character stands for too many other things to search for. */
const SHORTEST_NAME = 2;
const FLAGS = "giu";
/** What a pattern read with the `u` flag takes only escaped. */
const SYNTAX_CHARACTERS = /[.*+?^${}()|[\]\\/]/g;
const WORD = String.raw`[\p{L}\p{N}]`;
/** Neither inside a word, nor a part of an address or a host: `jane` is not in `jane.doe@x.test`. */
const NAME_START = String.raw`(?<!${WORD}|${WORD}[._@+\-])`;
const NAME_END = String.raw`(?!${WORD}|[._@+\-]${WORD})`;
const EMAIL_START = String.raw`(?<![\p{L}\p{N}._%+\-])`;
const EMAIL_END = String.raw`(?![\p{L}\p{N}_\-]|\.${WORD})`;

type Redact = (text: string) => string;

function literal(text: string): string {
  return text.replace(SYNTAX_CHARACTERS, "\\$&");
}

function redactorOf(patterns: string[]): Redact {
  if (patterns.length === 0) return (text) => text;
  const pattern = new RegExp(patterns.join("|"), FLAGS);
  return (text) => text.replace(pattern, ERASED_AUDIT_ACTOR_ID);
}

/** `json` with every string read through `text`, and every field name through `key`. */
function redactJson(json: string, text: Redact, key: Redact): string {
  return JSON.stringify(
    JSON.parse(json, (_name, value: JsonValue): JsonValue => {
      if (isString(value)) return text(value);
      if (!isPlainObject(value)) return value;
      return Object.fromEntries(
        Object.entries(value).map(([name, item]) => [key(name), item]),
      );
    }),
  );
}

const REDACTED_VALUES = z
  .object({
    recordId: z.string(),
    before: z.record(z.string(), z.json()),
    after: z.record(z.string(), z.json()),
    recordLabel: z.union([z.string(), z.record(z.string(), z.string())]),
    page: z.object({
      title: z.string(),
      path: z.string().optional(),
      tableId: z.string().optional(),
    }),
  })
  .partial();

/**
 * What an event must hold instead of what it holds, for it to name `member`
 * nowhere: nothing when it does not name them.
 *
 * Their id and addresses are unlike anyone else's, so they are replaced
 * wherever they are. A name is not. A full name is replaced wherever it is, and
 * a single word where it is a whole value, or anywhere in an event that is
 * about the member: one they made, of their own record, or that holds their id
 * or an address. A name another account shares is replaced in the last two
 * alone. A field name is replaced only for an id, an address or a full name: a
 * member called "Owner" renames no field.
 */
export function auditRedaction({ userId, emails, names }: ErasedMember) {
  const identifiers = [
    literal(userId),
    ...emails.map((email) => `${EMAIL_START}${literal(email)}${EMAIL_END}`),
  ];
  const identifies = redactorOf(identifiers);
  const searched = names.filter(
    ({ value }) => value.trim().length >= SHORTEST_NAME,
  );
  return (event: AuditValues & { actorId: string }): Partial<AuditValues> => {
    const own = event.recordId === userId;
    const values = AUDIT_VALUE_FIELDS.flatMap((field) => {
      const value = event[field];
      return value ? [{ field, json: JSON.stringify(value) }] : [];
    });
    const holdsIdentifier =
      own ||
      values.some(
        ({ json }) => redactJson(json, identifies, identifies) !== json,
      );
    const byMember = holdsIdentifier || event.actorId === userId;
    const fullNames: string[] = [];
    const words: string[] = [];
    for (const { value, shared } of searched) {
      if (shared && !holdsIdentifier) continue;
      const bounded = `${NAME_START}${literal(value)}${NAME_END}`;
      if (/\s/.test(value.trim())) fullNames.push(bounded);
      else words.push(byMember ? bounded : `^${literal(value)}$`);
    }
    const text = redactorOf([...identifiers, ...fullNames, ...words]);
    const key = redactorOf([...identifiers, ...fullNames]);
    const patch: Record<string, JsonValue> = {};
    for (const { field, json } of values) {
      const redacted =
        field === "recordLabel" && own
          ? JSON.stringify(ERASED_AUDIT_ACTOR_ID)
          : redactJson(json, text, key);
      if (redacted !== json)
        patch[field] = z.json().parse(JSON.parse(redacted));
    }
    return REDACTED_VALUES.parse(patch);
  };
}
