import { h } from "vue";
import type { MockupReplyOutcome } from "../../utils/mockupAnnotations";

/** The colour of a state, as the design system's badges say it: green done, orange waiting, red a problem, blue in progress, grey closed. */
export type StateTone = "success" | "warning" | "error" | "info" | "neutral";

/** What each outcome of a reply of the team says of the comment: fixed is done, planned in progress, a question waits on the customer, declined is closed. */
export const OUTCOME_TONES: Readonly<Record<MockupReplyOutcome, StateTone>> = {
  fixed: "success",
  planned: "info",
  question: "warning",
  refused: "neutral",
};

/** A state as a coloured badge. */
export function stateBadge(tone: StateTone, label: string) {
  return h("span", { class: "cf-tone", "data-tone": tone }, label);
}
