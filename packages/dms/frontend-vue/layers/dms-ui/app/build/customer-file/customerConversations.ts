import {
  customerWords,
  isCustomerNote,
  type MockupAnnotation,
} from "../utils/mockupAnnotations";
import type { MockupPageState } from "../utils/mockup";
import { statePageId } from "../utils/mockupPageStates";
import type { CustomerConversation } from "./customerFile";

const CUSTOMER_PREFIX = "customer-";

/**
 * The conversations a customer file holds, of `notes`: each comment of the
 * customer the team replied to in a file sent before or in this one, with
 * their answers, on the state of its page the file draws when it was written
 * on one, and on no page once its block or page was removed. This file
 * sends the replies of `sending` it holds, and `replies` names them. A file
 * holds only the comments written in a file exported as it is: for every
 * space, or for the space of `shown`, which draws the pages of `drawn`. A
 * comment written in another file may come from another customer, wherever
 * its block is now, and a comment whose block moved to a page this file does
 * not draw shows on no page. A note of the team, another reply not sent yet,
 * the AI's proposal, and a comment or an answer fetched from the staging,
 * which its workspace reads there, stay out.
 */
export function customerConversations(
  notes: readonly MockupAnnotation[],
  pages: readonly Pick<MockupPageState, "id" | "states">[],
  sending: ReadonlySet<string>,
  shown: { space: string; drawn: ReadonlySet<string> } | undefined,
) {
  const statesOf = new Map(
    pages.map(({ id, states = [] }) => [id, states.map(({ name }) => name)]),
  );
  const replies: string[] = [];
  const isDrawn = (page: string) => !shown || shown.drawn.has(page);
  const conversations = notes.flatMap((note): CustomerConversation[] => {
    if (!isCustomerNote(note) || note.fileSpace !== shown?.space) return [];
    if (note.workspace !== undefined) return [];
    const said = (note.messages ?? []).filter(
      (message) =>
        (message.from === "customer" && message.workspace === undefined) ||
        message.sentAt !== undefined ||
        sending.has(message.id),
    );
    if (!said.some((message) => message.from === "team")) return [];
    for (const { id, sentAt } of said) {
      if (sentAt === undefined && sending.has(id)) replies.push(id);
    }
    const { page, state, version } = note;
    return [
      {
        id: note.id.slice(CUSTOMER_PREFIX.length),
        ...(version !== undefined && { version }),
        ...(page !== undefined &&
          isDrawn(page) && {
            page:
              state !== undefined && statesOf.get(page)?.includes(state)
                ? statePageId(page, state)
                : page,
          }),
        messages: [
          { from: "customer", text: customerWords(note) },
          ...said.map(({ from, text, outcome }) => ({
            from,
            text,
            ...(from === "team" && outcome && { outcome }),
          })),
        ],
      },
    ];
  });
  return { conversations, replies };
}
