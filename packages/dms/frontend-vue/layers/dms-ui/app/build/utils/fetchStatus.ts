import { isNumber } from "../../../../dms-core/app/utils/type-check";
import { isRecord } from "./recordGuards";

/** The HTTP status a failed request carries, wherever the fetch client puts it; undefined for a failure that is no response. */
export function fetchStatus(cause: unknown): number | undefined {
  if (!isRecord(cause)) return undefined;
  const response = isRecord(cause.response) ? cause.response : {};
  return [cause.status, cause.statusCode, response.status].find(isNumber);
}
