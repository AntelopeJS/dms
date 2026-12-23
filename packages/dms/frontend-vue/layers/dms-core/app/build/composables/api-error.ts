import { toRaw } from "vue";
import { isBoolean, isNumber, isString } from "../../utils/type-check";
import { isRecord } from "../utils/record";
import type {
  ApiErrorParams,
  ApiErrorSeverity,
} from "../../composables/useApiErrorPresenter";

const MAX_DEPTH = 8;
const HTTP_FAILURE_MIN = 400;
const HTTP_CLIENT_MAX = 499;
const HTTP_STATUS_MAX = 599;
const SEVERITIES: readonly ApiErrorSeverity[] = ["info", "warning", "error"];

interface DecodedBody {
  key?: string;
  text?: string;
  params?: ApiErrorParams;
  severity?: ApiErrorSeverity;
  status?: number;
}

/** @internal */
export interface DecodedApiFailure {
  cancelled: boolean;
  identity: object | null;
  key?: string;
  /** A sentence the server wrote for a refusal (a 4xx), shown as it is. */
  text?: string;
  params?: ApiErrorParams;
  severity: ApiErrorSeverity;
}

type FailureInput = Parameters<typeof isRecord>[0];

type FailureRecord = Partial<
  Record<
    | "cause"
    | "response"
    | "data"
    | "_data"
    | "message"
    | "text"
    | "name"
    | "severity"
    | "params"
    | "status"
    | "statusCode"
    | "body",
    FailureInput
  >
>;

/** A response the backend answered with a failure status. */
interface FailedResponse {
  raw: object;
  data: FailureRecord["_data"];
  status: number;
}

function record(value: FailureInput): FailureRecord | undefined {
  return isRecord(value) && !Array.isArray(value) ? value : undefined;
}

function failureStatus(value: FailureInput): number | undefined {
  return isNumber(value) &&
    Number.isInteger(value) &&
    value >= HTTP_FAILURE_MIN &&
    value <= HTTP_STATUS_MAX
    ? value
    : undefined;
}

function severityIn(value: FailureInput): ApiErrorSeverity | undefined {
  return SEVERITIES.find((known) => known === value);
}

function isPlainParams(value: FailureInput): value is ApiErrorParams {
  if (!isRecord(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return (
    (prototype === Object.prototype || prototype === null) &&
    Object.values(value).every(
      (param) => isString(param) || isBoolean(param) || Number.isFinite(param),
    )
  );
}

function decodeBody(input: FailureInput): DecodedBody {
  let value = input;
  let status: number | undefined;
  const seen = new Set<unknown>();
  for (let depth = 0; depth < MAX_DEPTH; depth++) {
    if (seen.has(value)) return { status };
    seen.add(value);
    if (isString(value)) {
      const text = value;
      try {
        const parsed: unknown = JSON.parse(text);
        value = parsed;
        continue;
      } catch {
        return { key: text, status };
      }
    }
    const body = record(value);
    if (!body) return { status };
    const envelopeStatus = failureStatus(body.status);
    if (envelopeStatus !== undefined && body.body !== undefined) {
      status ??= envelopeStatus;
      value = body.body;
      continue;
    }
    return {
      key: isString(body.message) ? body.message : undefined,
      text: isString(body.text) ? body.text.trim() || undefined : undefined,
      severity: severityIn(body.severity),
      params: isPlainParams(body.params) ? body.params : undefined,
      status,
    };
  }
  return { status };
}

function failedResponseOf(entry: FailureRecord): FailedResponse | undefined {
  const response = record(entry.response);
  const status = failureStatus(response?.status);
  if (!response || status === undefined || !isRecord(entry.response))
    return undefined;
  return { raw: entry.response, data: response._data, status };
}

function severityOf(
  body: DecodedBody,
  status: number | undefined,
): ApiErrorSeverity {
  if (body.severity) return body.severity;
  return status !== undefined && status <= HTTP_CLIENT_MAX
    ? "warning"
    : "error";
}

/** @internal */
export function decodeApiFailure(error: FailureInput): DecodedApiFailure {
  let current = error;
  let identity: object | null = null;
  let request: DecodedBody | undefined;
  let local: FailureInput = error;
  let status: number | undefined;
  let cancelled = false;
  let hasFailedResponse = false;
  let params: ApiErrorParams | undefined;
  const seen = new Set<unknown>();
  for (let depth = 0; depth < MAX_DEPTH && !seen.has(current); depth++) {
    seen.add(current);
    const entry = record(current);
    if (!entry) {
      local = current;
      break;
    }
    if (isRecord(current)) identity = toRaw(current);
    local = entry.message;
    if (isPlainParams(entry.params)) params ??= entry.params;
    cancelled ||= entry.name === "AbortError";
    const failed = failedResponseOf(entry);
    if (failed) {
      identity = toRaw(failed.raw);
      request = decodeBody(entry.data ?? failed.data);
      status = failed.status;
      hasFailedResponse = true;
      break;
    }
    const entryStatus = failureStatus(entry.statusCode ?? entry.status);
    if (entry.data !== undefined || entryStatus !== undefined) {
      request = decodeBody(entry.data);
      status = entryStatus;
    }
    if (entry.cause === undefined) break;
    current = entry.cause;
  }
  const body = request ?? decodeBody(local);
  status ??= body.status;
  return {
    cancelled: cancelled && !hasFailedResponse,
    identity,
    key: body.key,
    ...(body.text &&
      status !== undefined &&
      status <= HTTP_CLIENT_MAX && { text: body.text }),
    params: { ...params, ...body.params },
    severity: severityOf(body, status),
  };
}
