import type { McpChannel } from "../channel";
import { textResult, type McpToolResult } from "../tool";
import type { StrictDelivery, StrictNotes } from "./constants";

/** The datasets a run could not read, and why. */
export interface DatasetNotices {
  evicted?: string[];
  revoked?: string[];
  warning?: string;
}

/** What a strict workspace's data tool answers the model: who its plain answer reached, what to say of it, and the datasets the call could not read. */
interface StrictAnswer extends DatasetNotices {
  delivery: StrictDelivery;
  note: string;
}

/** Where a strict workspace's plain answer goes: to the user when the client shows them what is meant for them, else nowhere. */
export function strictDeliveryOf(
  channel: McpChannel | undefined,
): StrictDelivery {
  return channel?.showsUserContent === true ? "user" : "none";
}

/**
 * A data tool's answer in a strict workspace. The model's block holds where
 * the plain answer went, the note for that delivery and the datasets the call
 * could not read: nothing the rows decide. The plain answer reaches the user
 * only, as a second block annotated for them, and only when the client says it
 * shows such a block to the user and keeps it from its model.
 *
 * @param plainAnswer What a workspace that is not strict would answer, as JSON
 * text: it is the user's block, whole.
 * @param notices The datasets the call could not read, which name no value.
 */
export function strictResult(
  notes: StrictNotes,
  delivery: StrictDelivery,
  plainAnswer: string,
  notices: DatasetNotices = {},
): McpToolResult {
  const forModel = textResult(
    JSON.stringify({
      delivery,
      note: notes[delivery],
      ...notices,
    } satisfies StrictAnswer),
  );
  if (delivery === "none") return forModel;
  return {
    ...forModel,
    content: [
      ...forModel.content,
      {
        type: "text",
        text: plainAnswer,
        annotations: { audience: ["user"] },
      },
    ],
  };
}
