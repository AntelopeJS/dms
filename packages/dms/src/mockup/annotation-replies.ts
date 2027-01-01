import { lockedAnnotations } from "./annotations";
import {
  isCustomerNote,
  readAnnotationsFile,
  type ReplyOutcome,
  writeAnnotationsFile,
} from "./annotations-file";
import { defaultMockupsDir } from "./files";
import type { MockupName } from "./model";

export {
  isCustomerNote,
  outcomeSchema,
  type ReplyOutcome,
} from "./annotations-file";

/** What proposing a reply answers: done, or why nothing changed. */
export type ReplyProposal =
  | { kind: "proposed" }
  | { kind: "no_mockup" }
  | { kind: "no_annotation" }
  | { kind: "not_customer" };

/**
 * Keeps the reply and the outcome the AI proposes for the customer's comment
 * `id`, in place of the one it proposed before. Nothing is sent and the
 * comment keeps its status: the user accepts or edits the reply, then sends it.
 */
export function proposeReply(
  name: MockupName,
  id: string,
  { text, outcome }: { text: string; outcome: ReplyOutcome },
  mockupsDir = defaultMockupsDir(),
): Promise<ReplyProposal> {
  return lockedAnnotations(mockupsDir, name, async (held) => {
    const file = await readAnnotationsFile(held.path);
    const note = file.annotations.find((entry) => entry.id === id);
    if (!note) return { kind: "no_annotation" };
    if (!isCustomerNote(note)) return { kind: "not_customer" };
    note.proposal = { text, outcome, at: new Date().toISOString() };
    await writeAnnotationsFile(held.path, file);
    return { kind: "proposed" };
  });
}

/** The ids of the replies of the team that no customer file took yet, of every note of `name`. */
export async function unsentReplies(
  name: MockupName,
  mockupsDir = defaultMockupsDir(),
): Promise<Set<string>> {
  const unsent = await lockedAnnotations(mockupsDir, name, async (held) => {
    const file = await readAnnotationsFile(held.path);
    return new Set(
      file.annotations.flatMap(({ messages = [] }) =>
        messages
          .filter((message) => message.from === "team" && !message.sentAt)
          .map((message) => message.id),
      ),
    );
  });
  return unsent instanceof Set ? unsent : new Set();
}

/**
 * Stamps the replies `ids` of `name` sent at `at`, as the customer file that
 * holds them is saved, or prepared for the staging when `toStaging` says so,
 * and answers the ids it stamped: a reply sent before keeps its date.
 */
export async function stampSentReplies(
  name: MockupName,
  ids: ReadonlySet<string>,
  at: Date,
  mockupsDir = defaultMockupsDir(),
  toStaging = false,
): Promise<string[]> {
  if (ids.size === 0) return [];
  const stamped = await lockedAnnotations(mockupsDir, name, async (held) => {
    const file = await readAnnotationsFile(held.path);
    const sentAt = at.toISOString();
    const done: string[] = [];
    for (const { messages = [] } of file.annotations) {
      for (const message of messages) {
        if (ids.has(message.id) && !message.sentAt) {
          message.sentAt = sentAt;
          if (toStaging) message.sentVia = "staging";
          done.push(message.id);
        }
      }
    }
    if (done.length > 0) await writeAnnotationsFile(held.path, file);
    return done;
  });
  return Array.isArray(stamped) ? stamped : [];
}
