import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { z } from "zod";
import { ListAuditEvents } from "../../implementations/dms/audit-trail";
import {
  AGENT_TASKS_PAGE,
  AGENT_TASKS_ROUTE,
} from "../attachment-host/agent-tasks";
import { callTool, clientOf, type Person } from "./data-tools";
import {
  actionId,
  HTTP_OK,
  idOf,
  proposed,
  SETTINGS_URL,
  type World,
} from "./action-world";

const APPROVALS_PAGE = "/settings/user/agent-approvals";
const TASK_LIST = `${AGENT_TASKS_ROUTE}/list?limit=100`;

export const APPROVALS_URL = pageRoutePath(APPROVALS_PAGE, "/approvals");
export const APPROVALS_PAGE_PATH = APPROVALS_PAGE;

export function approveUrl(proposalId: string): string {
  return pageRoutePath(APPROVALS_PAGE, `/approvals/${proposalId}/approve`);
}

export function denyUrl(proposalId: string): string {
  return pageRoutePath(APPROVALS_PAGE, `/approvals/${proposalId}/deny`);
}

export function dialogUrl(proposalId: string): string {
  return pageRoutePath(APPROVALS_PAGE, `/approvals/${proposalId}/dialog`);
}

const ShownText = z.union([z.string(), z.object({ key: z.string() })]);

const WaitingAnswer = z.object({
  results: z.array(
    z.looseObject({
      _id: z.string(),
      action: ShownText,
      place: ShownText,
      agent: z.string(),
      requestedAt: z.string(),
      expiresAt: z.string(),
    }),
  ),
  total: z.number(),
});

export async function setApprovalRequired(
  owner: Person,
  required: boolean,
): Promise<void> {
  const saved = await clientOf(owner).post(SETTINGS_URL, {
    approval_required: required,
  });
  expect(saved.status, JSON.stringify(saved.data)).to.equal(HTTP_OK);
}

/** What the member's Agent approvals page lists. */
export async function waitingFor(person: Person) {
  const listed = await clientOf(person).get(APPROVALS_URL);
  expect(listed.status, JSON.stringify(listed.data)).to.equal(HTTP_OK);
  return WaitingAnswer.parse(listed.data).results;
}

export async function waitingIds(person: Person): Promise<string[]> {
  return (await waitingFor(person)).map((row) => row._id);
}

/** Calls execute_action from a client that declares nothing and accepts no event stream. */
export function executeOnce(token: string, proposalId: string) {
  return callTool(
    token,
    "execute_action",
    { proposalId },
    `plain-${Date.now()}`,
  );
}

/** The `action` events of one record, as the audit log shows who decided and where. */
export async function actionEventsOf(tenantId: string, recordId: string) {
  const { events } = await ListAuditEvents({ tenantId, limit: 100 });
  return events
    .filter((event) => event.action === "action" && event.recordId === recordId)
    .map((event) => ({
      outcome: event.outcome,
      actorKind: event.actor.kind,
      surface: event.origin.surface,
    }));
}

/** Proposes archiving the agent task `label` with `token`, the owner's by default. */
export async function archiveProposal(
  w: World,
  label: string,
  token = w.ownerToken,
) {
  const archive = await actionId(token.token, AGENT_TASKS_PAGE, "archive");
  return proposed(token.token, {
    actionId: archive,
    input: { rowIds: [idOf(w, label)] },
  });
}

const AddedTask = z.looseObject({ _id: z.string() });

export async function addTask(w: World, label: string): Promise<string> {
  const client = clientOf(w.owner);
  const added = await client.post(`${AGENT_TASKS_ROUTE}/new`, { label });
  expect(added.status, JSON.stringify(added.data)).to.equal(HTTP_OK);
  const listed = z
    .object({ results: z.array(AddedTask.extend({ label: z.string() })) })
    .parse((await client.get(TASK_LIST)).data);
  const id = listed.results.find((row) => row.label === label)?._id;
  expect(id, `no task ${label}`).to.be.a("string");
  w.tasks.set(label, id ?? "");
  return id ?? "";
}
