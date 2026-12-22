import { AsyncLocalStorage } from "node:async_hooks";
import type { TenantAccessResult } from "@antelopejs/interface-dms/tenant-access";

interface AccessAnswers {
  tenantAccess: Map<string, TenantAccessResult>;
  permissions: Map<string, Set<string>>;
}

interface AccessRequest {
  answers: AccessAnswers | undefined;
}

const accessRequests = new AsyncLocalStorage<AccessRequest | undefined>();

/**
 * Serves one request whose access checks are evaluated once each. Its answers
 * go when `serve` settles, so work that outlives it evaluates again.
 */
export async function withSharedAccessChecks<T>(
  serve: () => Promise<T>,
): Promise<T> {
  const request: AccessRequest = {
    answers: { tenantAccess: new Map(), permissions: new Map() },
  };
  try {
    return await accessRequests.run(request, serve);
  } finally {
    request.answers = undefined;
  }
}

/**
 * The answer to `question`, evaluated unless the request being served already
 * has it. Each caller gets its own copy and a failure is never kept. A check
 * that `evaluate` itself asks for neither reads the request's answers nor adds
 * to them.
 */
export async function answerOncePerRequest<T>(
  answersOf: (answers: AccessAnswers) => Map<string, T>,
  question: readonly unknown[],
  evaluate: () => Promise<T>,
  copy: (answer: T) => T,
): Promise<T> {
  const answers = accessRequests.getStore()?.answers;
  if (!answers) return evaluate();
  const known = answersOf(answers);
  const key = JSON.stringify(question);
  const answered = known.get(key);
  if (answered !== undefined) return copy(answered);
  const answer = await accessRequests.run(undefined, evaluate);
  known.set(key, copy(answer));
  return answer;
}
