import {
  MILLISECONDS_PER_DAY,
  MILLISECONDS_PER_HOUR,
  MILLISECONDS_PER_MINUTE,
} from "@antelopejs/interface-dms/utils/internal/time";
import { getConfig } from "./internal/state";
import type { UserErasureConfig } from "./internal/user-erasure-config";

const MISSING_MODULE_DAYS = 30;

const DEFAULT_USER_ERASURE: UserErasureConfig = {
  pollEveryMs: MILLISECONDS_PER_MINUTE,
  firstRetryMs: MILLISECONDS_PER_MINUTE,
  maxRetryMs: MILLISECONDS_PER_HOUR,
  holdMs: 2 * MILLISECONDS_PER_MINUTE,
  missingModuleMs: MISSING_MODULE_DAYS * MILLISECONDS_PER_DAY,
};

export function getUserErasureConfig(): UserErasureConfig {
  return { ...DEFAULT_USER_ERASURE, ...getConfig().userErasure };
}
