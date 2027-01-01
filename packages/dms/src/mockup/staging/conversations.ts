import type { MockupFeedback } from "../../db";
import type { MockupAnnotation } from "../annotations";
import {
  CUSTOMER_PREFIX,
  isCustomerNote,
  type ReplyOutcome,
} from "../annotations-file";
import type { MockupView } from "../history-views";
import { statePageId } from "../page-states";

/**
 * A comment of a customer the team replied to, as the customer file shows it:
 * their words, then each answer and reply. `status` is `resolved` once the
 * team's reply closed it and no member wrote on it since the team read it.
 */
export interface StagingConversation {
  id: string;
  page?: string;
  version?: number;
  status: "open" | "resolved";
  messages: {
    from: "customer" | "team";
    text: string;
    outcome?: ReplyOutcome;
  }[];
}

/** The workspace a staging file is read for: its id, and every comment, reply and answer its members wrote on the mockup. */
export interface StagingWorkspace {
  tenant: string;
  rows: readonly MockupFeedback[];
}

/** The conversations a workspace reads, and the keys of its rows they hold already: the comment each came from, and each answer the team read. */
export interface WorkspaceConversations {
  conversations: StagingConversation[];
  held: Set<string>;
}

/** The rows of `workspace` of the kind `kind`, by key. */
function rowsOf(
  workspace: StagingWorkspace | undefined,
  kind: MockupFeedback["kind"],
): Map<string, MockupFeedback> {
  return new Map(
    (workspace?.rows ?? []).flatMap((row) =>
      row.kind === kind ? [[row.key, row] as const] : [],
    ),
  );
}

/** The page or state of `view` that `note` is on, if `view` draws its page. */
function pageOf(
  { page, state }: MockupAnnotation,
  statesOf: ReadonlyMap<string, ReadonlySet<string>>,
): string | undefined {
  const states = page === undefined ? undefined : statesOf.get(page);
  if (page === undefined || !states) return undefined;
  return state !== undefined && states.has(statePageId(page, state))
    ? statePageId(page, state)
    : page;
}

/**
 * The conversations on the customers' comments that the team replied to, as
 * `workspace` reads them on `view`: each comment written in a customer file
 * of every space, and each comment a member of `workspace` wrote on the
 * staging while it is still there, never one of another workspace or one its
 * author deleted. A message from the staging shows its author's words as
 * they are now, and one its author deleted goes; an answer of another
 * workspace never shows. The reply the AI proposes, which waits for the
 * team, stays out, and so does a note of the team. A conversation stays open
 * while a member of `workspace` wrote on it after the team read it.
 */
export function customerConversations(
  notes: readonly MockupAnnotation[],
  view: Pick<MockupView, "pages">,
  workspace: StagingWorkspace | undefined,
): WorkspaceConversations {
  const statesOf = new Map(
    view.pages.map(({ id, states = [] }) => [
      id,
      new Set(states.map((state) => state.id)),
    ]),
  );
  const comments = rowsOf(workspace, "comment");
  const replies = rowsOf(workspace, "reply");
  const held = new Set<string>();
  const conversations = notes.flatMap((note): StagingConversation[] => {
    if (!isCustomerNote(note) || note.fileSpace !== undefined) return [];
    if (note.withdrawnAt !== undefined) return [];
    const messages = note.messages ?? [];
    if (!messages.some((message) => message.from === "team")) return [];
    const id = note.id.slice(CUSTOMER_PREFIX.length);
    const read = note.importedText ?? note.text;
    const comment = note.workspace === undefined ? undefined : comments.get(id);
    if (note.workspace !== undefined) {
      if (note.workspace !== workspace?.tenant || !comment) return [];
      held.add(id);
    }
    let isChanged = comment !== undefined && comment.text !== read;
    const said = messages.flatMap(
      ({
        id: key,
        from,
        text,
        outcome,
        workspace: author,
      }): StagingConversation["messages"] => {
        if (from === "team") {
          return [{ from, text, ...(outcome && { outcome }) }];
        }
        if (author === undefined) return [{ from, text }];
        const reply = replies.get(key);
        if (author !== workspace?.tenant || reply?.comment !== id) return [];
        held.add(key);
        isChanged ||= reply.text.trim() !== text;
        return [{ from, text: reply.text }];
      },
    );
    const isAnsweredSince = [...replies.values()].some(
      (reply) => reply.comment === id && !held.has(reply.key),
    );
    const page = pageOf(note, statesOf);
    const { version } = note;
    return [
      {
        id,
        ...(version !== undefined && { version }),
        ...(page !== undefined && { page }),
        status:
          note.status === "resolved" && !isChanged && !isAnsweredSince
            ? "resolved"
            : "open",
        messages: [{ from: "customer", text: comment?.text ?? read }, ...said],
      },
    ];
  });
  return { conversations, held };
}
