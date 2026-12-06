import type { McpChannel } from "../channel";
import { textResult, type McpToolResult } from "../tool";
import {
  STRICT_COMPUTE_NOTES,
  STRICT_SCRIPT_THREW,
  STRICT_STRUCTURE_KEY,
  type StrictDelivery,
} from "./constants";
import { type ResultStructure, structureOf } from "./result-structure";
import type { SandboxOutcome } from "./sandbox";

/** The datasets a run could not read, and why. */
export interface DatasetNotices {
  evicted?: string[];
  revoked?: string[];
  warning?: string;
}

/** What a strict workspace's data_compute answer to the model holds of a result: where its value went and its structure, never the value. */
type StrictComputeAnswer = DatasetNotices & {
  delivery: StrictDelivery;
  note: string;
} & { [Key in typeof STRICT_STRUCTURE_KEY]: ResultStructure };

/** What a strict workspace's data_compute answer to the model holds of a failure: its error, which no value of the data can be in. */
interface StrictComputeFailure {
  ok: false;
  error: { code: string; detail: string };
  delivery: StrictDelivery;
}

/** Where a strict workspace's result goes: to the user when the client shows them what is meant for them, else nowhere. */
export function strictDeliveryOf(
  channel: McpChannel | undefined,
): StrictDelivery {
  return channel?.showsUserContent === true ? "user" : "none";
}

function strictFailureOf(
  outcome: Extract<SandboxOutcome, { ok: false }>,
  notices: DatasetNotices,
  delivery: StrictDelivery,
): StrictComputeFailure {
  const detail =
    outcome.thrown === undefined
      ? outcome.error
      : `${outcome.thrown}: ${STRICT_SCRIPT_THREW[delivery]}`;
  return {
    ok: false,
    error: {
      code: "script_failed",
      detail:
        notices.warning === undefined ? detail : `${detail} ${notices.warning}`,
    },
    delivery,
  };
}

/**
 * The answer of data_compute in a strict workspace. The model's block holds
 * the result's structure and where its value went, never the value: the value
 * reaches the user only, as a second block annotated for them, and only when
 * the client says it shows such a block to the user and keeps it from its
 * model. A script's failure whose message may quote a dataset value is kept
 * the same way.
 *
 * @param plainAnswer What a workspace that is not strict would answer, as JSON
 * text: it is the user's block, whole.
 */
export function strictComputeResult(
  outcome: SandboxOutcome,
  notices: DatasetNotices,
  delivery: StrictDelivery,
  plainAnswer: string,
): McpToolResult {
  const forModel = outcome.ok
    ? textResult(
        JSON.stringify({
          delivery,
          [STRICT_STRUCTURE_KEY]: structureOf(outcome.value),
          note: STRICT_COMPUTE_NOTES[delivery],
          ...notices,
        } satisfies StrictComputeAnswer),
      )
    : textResult(
        JSON.stringify(strictFailureOf(outcome, notices, delivery)),
        true,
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
