import {
  isCustomerNote,
  type MockupAnnotation,
} from "../utils/mockupAnnotations";
import type { MockupPageState } from "../utils/mockup";
import { statePageId } from "../utils/mockupPageStates";
import type { CustomerConversation } from "./customerFile";

const CUSTOMER_PREFIX = "customer-";

/**
 * The conversations a customer file holds, of `notes`: each comment of the
 * customer the team replied to in a file sent before or as this one is made,
 * with their answers, on the state of its page the file draws when it was
 * written on one. A note of the team, a reply not sent yet and the AI's
 * proposal stay in the Studio.
 */
export function customerConversations(
  notes: readonly MockupAnnotation[],
  pages: readonly Pick<MockupPageState, "id" | "states">[],
): CustomerConversation[] {
  const statesOf = new Map(
    pages.map(({ id, states = [] }) => [id, states.map(({ name }) => name)]),
  );
  return notes.flatMap((note) => {
    if (!isCustomerNote(note) || note.page === undefined) return [];
    const said = (note.messages ?? []).filter(
      (message) => message.from === "customer" || message.sentAt !== undefined,
    );
    if (!said.some((message) => message.from === "team")) return [];
    return [
      {
        id: note.id.slice(CUSTOMER_PREFIX.length),
        page:
          note.state !== undefined &&
          statesOf.get(note.page)?.includes(note.state)
            ? statePageId(note.page, note.state)
            : note.page,
        messages: [
          { from: "customer", text: note.text },
          ...said.map(({ from, text, outcome }) => ({
            from,
            text,
            ...(from === "team" && outcome && { outcome }),
          })),
        ],
      },
    ];
  });
}
