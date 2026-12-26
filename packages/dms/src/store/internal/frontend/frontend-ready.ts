import { HTTPResult } from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { z } from "zod";
import {
  assertFrontendBootstrap,
  decideLayerAccess,
  resolveBootstrapOutcome,
} from "./frontend-bootstrap";
import { frontendModuleVersions } from "./frontend-modules";
import { warnOnceFor } from "./warn-once";

/** A frontend module a frontend server serves, and its package's version. */
export interface ServedFrontendModule {
  name: string;
  version?: string;
}

/**
 * What the frontend server last reported it serves, after `ajs dms dev` or
 * `ajs dms start` became ready: the frontend modules built into it. The module
 * store compares the names with the layers a module registered to tell when
 * the interface of a module it just installed or removed is live.
 */
export interface FrontendAcknowledgement {
  modules: Set<string>;
  /** The dms-frontend release that reported. */
  version: string;
  receivedAt: number;
}

/** A frontend module both sides serve, at two package versions. */
export interface FrontendVersionDrift {
  name: string;
  served?: string;
  running?: string;
}

let acknowledgement: FrontendAcknowledgement | undefined;

/**
 * The modules a frontend serves at another package version than the one this
 * backend registered them from: a frontend and a backend built from two
 * commits. A module either side lacks is not a drift; the store tells those.
 *
 * @param served What the frontend reported
 * @param running Package version of each registered module, by name
 */
export function findVersionDrift(
  served: readonly ServedFrontendModule[],
  running: ReadonlyMap<string, string | undefined>,
): FrontendVersionDrift[] {
  return served
    .filter(({ name }) => running.has(name))
    .filter(({ name, version }) => running.get(name) !== version)
    .map(({ name, version }) => ({
      name,
      served: version,
      running: running.get(name),
    }));
}

/** The version as the log shows it: a report may hold any text there. */
const printed = (version: string): string => version.replace(/[^\w.+-]/g, "?");

function describeDrift({
  name,
  served,
  running,
}: FrontendVersionDrift): string {
  return `${name} ${served === undefined ? "(unknown version)" : printed(served)} (backend: ${running ?? "unknown version"})`;
}

function warnOnVersionDrift(served: readonly ServedFrontendModule[]): void {
  const drift = findVersionDrift(served, frontendModuleVersions());
  if (drift.length === 0) return;
  Logging.Warn(
    `[DMS] The frontend server serves other module versions than this backend runs: ${drift.map(describeDrift).join(", ")}. ` +
      "Deploy the frontend and the backend from the same commit.",
  );
}

/**
 * What the backend does with a report no credential vouches for: it keeps
 * nothing of it, and only names, once each, its own modules the report says are
 * served at another version.
 */
function notifyUnverifiedReport(served: readonly ServedFrontendModule[]): void {
  const running = frontendModuleVersions();
  for (const { name } of findVersionDrift(served, running)) {
    warnOnceFor(
      notifyUnverifiedReport,
      name,
      `[DMS] A frontend server that presents no valid bootstrap credential says it serves another version of ${name} than this backend runs. ` +
        "Deploy the frontend and the backend from the same commit. The module store does not read its report: " +
        "set frontend.bootstrapSecret in the backend config and DMS_BOOTSTRAP_SECRET where the frontend runs.",
    );
  }
}

/** Keeps the report the module store reads, and warns about other versions. */
function recordFrontendReady(
  modules: readonly ServedFrontendModule[],
  version: string,
): void {
  acknowledgement = {
    modules: new Set(modules.map((module) => module.name)),
    version,
    receivedAt: Date.now(),
  };
  warnOnVersionDrift(modules);
}

/** The last report, or undefined when no frontend server has reported yet. */
export function getFrontendAcknowledgement():
  | FrontendAcknowledgement
  | undefined {
  return acknowledgement;
}

const MAX_REPORTED_MODULES = 500;
const MAX_VERSION_LENGTH = 64;
const HTTP_BAD_REQUEST = 400;
const MAX_NAME_LENGTH = 214;

const frontendReadySchema = z.object({
  modules: z
    .array(
      z.object({
        name: z.string().min(1).max(MAX_NAME_LENGTH),
        version: z.string().min(1).max(MAX_VERSION_LENGTH).optional(),
      }),
    )
    .max(MAX_REPORTED_MODULES),
  version: z.string().min(1).max(MAX_VERSION_LENGTH),
});

export function parseFrontendReady(
  body: JsonValue | undefined,
): ReturnType<typeof frontendReadySchema.parse> {
  const parsed = frontendReadySchema.safeParse(body);
  if (parsed.success) return parsed.data;
  throw new HTTPResult(HTTP_BAD_REQUEST, String(parsed.error));
}

/**
 * `POST /dms/frontend/ready`: a frontend server reports the modules it
 * serves with their package versions. Gated like the manifest, since it comes
 * from the same tool. On an instance that does not gate them, a report without
 * the credential is answered and not kept.
 */
export function receiveFrontendReady(
  bootstrapHeader: string | undefined,
  body: JsonValue | undefined,
): void {
  const outcome = resolveBootstrapOutcome(bootstrapHeader);
  const access = decideLayerAccess(outcome);
  if (access === "refuse") assertFrontendBootstrap(outcome);
  const { modules, version } = parseFrontendReady(body);
  if (access === "allow") recordFrontendReady(modules, version);
  else notifyUnverifiedReport(modules);
}
