import { randomBytes, randomUUID } from "node:crypto";
import { ASSISTANT_TOKEN_CLIENT } from "@antelopejs/interface-dms/ai";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import { type McpActionProposal, McpActionProposalModel } from "../../db";
import type { MemberClient } from "../data/as-member";
import { listPages } from "../data/catalog";
import { DATA_LIST_PAGES_TOOL_NAME } from "../data/constants";
import { PageLayoutSchema } from "../data/layouts";
import { containsHiddenValue, HIDDEN_VALUE_REFUSAL } from "../hidden-values";
import { type JsonObject, JsonObjectSchema } from "../json";
import { approvesInChat, type McpMember } from "../member";
import { requestApproval } from "./approval";
import { canonicalJson } from "./canonical";
import { type CatalogueAction, catalogueOf, ID_SEPARATOR } from "./catalogue";
import { PROPOSAL_TTL_MS } from "./constants";
import { refuseHiddenFields } from "./hidden";
import {
  type Drafted,
  draft,
  InputSchema,
  issues,
  previewOf,
  previousOf,
  visibleRows,
} from "./draft";
import { ActionRefusal } from "./refusal";

const PROPOSAL_ID_BYTES = 16;

/**
 * What one member token's executes are counted under: all of a member's chat
 * tokens count as one, and so do all the tokens of one agent connection.
 */
export function rateKeyOf(member: McpMember): string {
  if (member.binding.kind === "connection") {
    return `connection:${member.binding.connectionId}`;
  }
  if (member.client === ASSISTANT_TOKEN_CLIENT) {
    return `${ASSISTANT_TOKEN_CLIENT}:${String(member.user._id)}`;
  }
  return `token:${member.tokenId ?? String(member.user._id)}`;
}

/** The actions of one page served to the member, none of them reaching a field hidden from AI. */
export async function pageActions(
  reader: MemberClient,
  path: string,
): Promise<{ title?: string; actions: CatalogueAction[] }> {
  const page = (await listPages(reader)).find((p) => p.path === path);
  if (page === undefined) {
    throw new ActionRefusal(
      "no_page",
      `No page ${path} is served to this member: call ${DATA_LIST_PAGES_TOOL_NAME}.`,
    );
  }
  const layout = await reader.get(page.layoutUrl, PageLayoutSchema);
  const excluded = await reader.excludedFields();
  return { title: page.title, actions: catalogueOf(path, layout, excluded) };
}

/** One action served to the member, by its id. */
export async function findAction(
  reader: MemberClient,
  actionId: string,
): Promise<{ action: CatalogueAction; title?: string }> {
  const [path] = actionId.split(ID_SEPARATOR);
  const { title, actions } = await pageActions(reader, path);
  const action = actions.find((candidate) => candidate.id === actionId);
  if (action === undefined) {
    throw new ActionRefusal(
      "no_action",
      `No action ${actionId} is available to this member: call list_actions for the page.`,
    );
  }
  return { action, title };
}

/** What `propose_action` answers: the preview, and whether the proposal waits for the member on their Approvals tab. */
export interface Proposed {
  preview: JsonObject;
  onDashboard: boolean;
}

interface ProposalMoment {
  now: Date;
  approvalRequired: boolean;
}

async function store(
  member: McpMember,
  drafted: Drafted,
  canonicalInput: string,
  undoOf: string | undefined,
  { now, approvalRequired }: ProposalMoment,
): Promise<Proposed> {
  const model = GetModel(McpActionProposalModel, member.tenantId);
  const rateKey = rateKeyOf(member);
  const userId = String(member.user._id);
  const open = await model.findOpen(
    { rateKey, userId, actionId: drafted.action.id, canonicalInput },
    now,
  );
  if (open !== undefined) {
    const placed = approvalRequired
      ? await requestApproval(member.tenantId, open, now)
      : open;
    return {
      preview: open.preview,
      onDashboard: placed.approvalRequestedAt !== undefined,
    };
  }
  const id = randomBytes(PROPOSAL_ID_BYTES).toString("hex");
  const expiresAt = new Date(now.getTime() + PROPOSAL_TTL_MS);
  const preview = JsonObjectSchema.parse(
    JSON.parse(JSON.stringify(previewOf(id, expiresAt, drafted, undoOf))),
  );
  const row: Partial<McpActionProposal> = {
    _id: id,
    revision: randomUUID(),
    userId,
    rateKey,
    actionId: drafted.action.id,
    kind: drafted.action.kind,
    canonicalInput,
    requests: drafted.requests,
    preview,
    createdAt: now,
    expiresAt,
  };
  if (member.tokenId !== undefined) row.tokenId = member.tokenId;
  if (member.client !== undefined) row.client = member.client;
  if (drafted.edits !== undefined)
    row.previous = previousOf(drafted.rows, drafted.edits);
  if (undoOf !== undefined) row.undoOf = undoOf;
  if (approvalRequired) row.approvalRequestedAt = now;
  await model.insert(row);
  return { preview, onDashboard: approvalRequired };
}

/** The arguments of `propose_action`. */
export type ProposeArgs =
  | { actionId: string; input?: JsonObject }
  | { undoOf: string };

function inverseKind(kind: string): "archive" | "restore" | "edit" | undefined {
  if (kind === "archive") return "restore";
  if (kind === "restore") return "archive";
  if (kind === "edit") return "edit";
  return undefined;
}

const RunOutcomeSchema = z.object({
  results: z.array(z.object({ rowId: z.string().optional(), ok: z.boolean() })),
});

function succeededRows(outcome: McpActionProposal["outcome"]): Set<string> {
  const results = RunOutcomeSchema.safeParse(outcome).data?.results ?? [];
  return new Set(
    results.flatMap((result) =>
      result.ok && result.rowId !== undefined ? [result.rowId] : [],
    ),
  );
}

async function draftUndo(
  member: McpMember,
  reader: MemberClient,
  undoOf: string,
): Promise<Drafted> {
  const source = await GetModel(McpActionProposalModel, member.tenantId).find(
    undoOf,
  );
  const succeeded = succeededRows(source?.outcome);
  const kind = source === undefined ? undefined : inverseKind(source.kind);
  if (
    source === undefined ||
    source.userId !== String(member.user._id) ||
    source.usedAt === undefined ||
    succeeded.size === 0 ||
    kind === undefined
  ) {
    throw new ActionRefusal(
      "no_undo",
      `Proposal ${undoOf} ran no action this member can undo.`,
    );
  }
  const segments = source.actionId.split(ID_SEPARATOR);
  const inverseId = [...segments.slice(0, -1), kind].join(ID_SEPARATOR);
  const { action, title } = await findAction(reader, inverseId);
  const rowIds = [
    ...new Set(source.requests.flatMap((request) => request.rowIds)),
  ].filter((rowId) => succeeded.has(rowId));
  if (kind !== "edit") {
    const drafted = await draft(reader, action, { rowIds });
    return { ...drafted, pageTitle: title };
  }
  const edits = Object.fromEntries(
    Object.entries(source.previous ?? {}).filter(([rowId]) =>
      succeeded.has(rowId),
    ),
  );
  for (const values of Object.values(edits)) {
    refuseHiddenFields(Object.keys(values), action.table.hidden);
  }
  const rows = await visibleRows(
    reader,
    action,
    Object.keys(edits),
    Object.values(edits).flatMap((values) => Object.keys(values)),
  );
  return {
    action,
    pageTitle: title,
    rowIds: Object.keys(edits),
    rows,
    edits,
    requests: Object.entries(edits).map(([id, values]) => ({
      method: "PUT",
      path: `${action.table.location}/edit?id=${encodeURIComponent(id)}`,
      body: values,
      rowIds: [id],
    })),
  };
}

/**
 * Proposes one action as the member: re-derives it from the page served to
 * them, validates the input, reads the rows it acts on, dry-runs it and stores
 * a single-use proposal answering its preview. A proposal from any client
 * but the dashboard assistant is put on the member's Approvals tab of My AI
 * agents. Nothing is written to the member's data.
 */
export async function propose(
  member: McpMember,
  reader: MemberClient,
  args: ProposeArgs,
  now = new Date(),
): Promise<Proposed> {
  if (containsHiddenValue.parse(args)) {
    throw new ActionRefusal("hidden_value", HIDDEN_VALUE_REFUSAL);
  }
  const approvalRequired = !approvesInChat(member);
  if ("undoOf" in args) {
    const drafted = await draftUndo(member, reader, args.undoOf);
    return store(
      member,
      drafted,
      canonicalJson({ undoOf: args.undoOf }),
      args.undoOf,
      { now, approvalRequired },
    );
  }
  const parsed = InputSchema.safeParse(args.input ?? {});
  if (!parsed.success)
    throw new ActionRefusal("bad_input", issues(parsed.error));
  const { action, title } = await findAction(reader, args.actionId);
  const drafted = await draft(reader, action, parsed.data);
  return store(
    member,
    { ...drafted, pageTitle: title },
    canonicalJson({ actionId: args.actionId, input: args.input ?? {} }),
    undefined,
    { now, approvalRequired },
  );
}
