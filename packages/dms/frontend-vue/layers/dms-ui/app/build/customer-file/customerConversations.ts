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
 * on one, and on no page once its block or page was removed. This file sends the replies of `sending` it holds, and `replies`
 * names them. A note of the team, another reply not sent yet and the AI's
 * proposal stay in the Studio.
 */
export function customerConversations(
  notes: readonly MockupAnnotation[],
  pages: readonly Pick<MockupPageState, "id" | "states">[],
  sending: ReadonlySet<string>,
) {
  const statesOf = new Map(
    pages.map(({ id, states = [] }) => [id, states.map(({ name }) => name)]),
  );
  const replies: string[] = [];
  const conversations = notes.flatMap((note): CustomerConversation[] => {
    if (!isCustomerNote(note)) return [];
    const said = (note.messages ?? []).filter(
      (message) =>
        message.from === "customer" ||
        message.sentAt !== undefined ||
        sending.has(message.id),
    );
    if (!said.some((message) => message.from === "team")) return [];
    for (const { id, sentAt } of said) {
      if (sentAt === undefined && sending.has(id)) replies.push(id);
    }
    const { page, state } = note;
    return [
      {
        id: note.id.slice(CUSTOMER_PREFIX.length),
        ...(page !== undefined && {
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
