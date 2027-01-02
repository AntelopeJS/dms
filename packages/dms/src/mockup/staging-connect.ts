import { randomBytes } from "node:crypto";
import {
  type AllowedOrigin,
  Controller,
  Get,
  GetCorsConfig,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  Put,
} from "@antelopejs/interface-api";
import { z } from "zod";
import { getConfig, isBuilderEnabled, studioStagingUrl } from "../config";
import { literalString } from "../implementations/dms-builder/engine/constant-value";
import { shadowing } from "../implementations/dms-builder/engine/inherited-variables";
import { errorText } from "../implementations/dms-builder/engine/map-resources-pages";
import { ownModuleId } from "../implementations/dms-builder/engine/own-connections";
import {
  MODULES,
  objectAt,
  propertyNamed,
  StepRefusal,
} from "../implementations/dms-builder/engine/project-config";
import { configureProject } from "../implementations/dms-builder/engine/project-config-ops";
import { readableConfig } from "../implementations/dms-builder/engine/project-config-readers";
import {
  type EnvCommitRisk,
  EnvRefusal,
  envFileText,
  projectEnvRisk,
  projectVariable,
  restoreProjectEnv,
  setEnvironmentVariable,
} from "../implementations/dms-builder/engine/project-env";
import { MOCKUP_API } from "./fixtures";
import { MockupOwnerController } from "./owner-controller";
import { HTTP_CONFLICT, nameOf, readBody } from "./refusals";
import { isSafeStagingUrl, LOOPBACK_HOSTS } from "./staging-fetch";
import { MIN_TOKEN_LENGTH, STUDIO_TOKEN_ENV } from "./staging/token";

const HTTP_FORBIDDEN = 403;
/** The bytes of a secret the Studio makes: 43 characters once written in base64url. */
const SECRET_BYTES = 32;
const STAGING_URL_KEY = "stagingUrl";

const connectSchema = z
  .object({
    address: z.string().trim().min(1).max(2000),
    newSecret: z.boolean().optional(),
  })
  .strict();

/** Whether a secret is set, in `.env` or in the environment that started the project: `short` when it is under 32 characters. */
type SecretState = "none" | "set" | "short";

/**
 * What the Studio's **Connect a staging…** window reads. It never holds the
 * secret or any part of it.
 */
export interface StagingConnection {
  /** Whether the running project has `studio.stagingUrl`, which shows **Get the staging comments**. */
  isSet: boolean;
  /** The address `antelope.config.ts` gives the staging, or the running one when it gives none the Studio can read. */
  address?: string;
  secret: SecretState;
  /** Why the Studio cannot write `.env`, when git might commit it. */
  envRisk?: EnvCommitRisk;
  /** Whether the running project lacks the address or the secret the files hold, which it loads at its next start. */
  restartNeeded: boolean;
}

/** Why the window's write did nothing, each with the translation key it answers. */
type ConnectRefusal =
  | "builder_off"
  | "address_invalid"
  | "address_by_hand"
  | "secret_short"
  | "secret_outside_env"
  | "env_not_ignored"
  | "env_unknown"
  | "write_refused"
  | "no_secret";

function refused(reason: ConnectRefusal, reasonText?: string): HTTPResult {
  return new HTTPResult(HTTP_CONFLICT, {
    message: `$dms.refusals.mockup.staging_${reason}`,
    ...(reasonText !== undefined && { params: { reason: reasonText } }),
  });
}

/** The address as `studio.stagingUrl` keeps it, or nothing when a secret may not travel to it or it holds an account, a query or a fragment. */
function addressOf(raw: string): string | undefined {
  const url = URL.parse(raw);
  if (
    !url ||
    !isSafeStagingUrl(url) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return undefined;
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

/** What `antelope.config.ts` gives `studio.stagingUrl`: nothing, a plain string, or code the Studio does not rewrite. */
type WrittenAddress =
  | { kind: "none" }
  | { kind: "plain"; address: string }
  | { kind: "code" };

function writtenAddress(): WrittenAddress {
  const draft = readableConfig();
  if (!draft) return { kind: "none" };
  try {
    const studio = objectAt(draft, [
      MODULES,
      ownModuleId(),
      "config",
      "studio",
    ]);
    const property = studio && propertyNamed(studio, STAGING_URL_KEY);
    if (!property) return { kind: "none" };
    const address = literalString(property.getInitializer())?.trim();
    return address ? { kind: "plain", address } : { kind: "code" };
  } catch (error) {
    if (error instanceof StepRefusal) return { kind: "code" };
    throw error;
  }
}

/** The plain address `antelope.config.ts` gives the staging, if any. */
function plainAddress(): string | undefined {
  const written = writtenAddress();
  return written.kind === "plain" ? written.address : undefined;
}

/** The secret the project starts with: the one of `.env`, else the one of the environment that started it. */
function currentSecret(): string | undefined {
  const value =
    projectVariable(STUDIO_TOKEN_ENV) ?? process.env[STUDIO_TOKEN_ENV];
  return value?.trim() || undefined;
}

function secretState(): SecretState {
  const secret = currentSecret();
  if (secret === undefined) return "none";
  return secret.length < MIN_TOKEN_LENGTH ? "short" : "set";
}

/** Whether the running project lacks what `antelope.config.ts` and `.env` now hold. A secret the environment that started it overrides would not load at a restart either. */
function isRestartNeeded(): boolean {
  const address = plainAddress();
  const secret = projectVariable(STUDIO_TOKEN_ENV)?.trim();
  const isAddressStale =
    address !== undefined && address !== studioStagingUrl();
  const isSecretStale =
    !!secret &&
    secret !== process.env[STUDIO_TOKEN_ENV]?.trim() &&
    shadowing(STUDIO_TOKEN_ENV, secret) === undefined;
  return isAddressStale || isSecretStale;
}

function isAllowedBy(origin: string, allowed: AllowedOrigin | undefined) {
  return [allowed ?? []]
    .flat()
    .some((entry) =>
      entry instanceof RegExp ? entry.test(origin) : entry === origin,
    );
}

/**
 * Whether a browser request from `origin` comes from the dashboard: from the
 * API's own origin, the machine itself, the dashboard's address, or an origin
 * the api module lets call it. A request with no origin comes from no other
 * site's page.
 */
async function isDashboardOrigin(
  origin: string | undefined,
  host: string | undefined,
): Promise<boolean> {
  if (origin === undefined) return true;
  const url = URL.parse(origin);
  if (!url) return false;
  const client = getConfig().clientBaseUrl;
  return (
    url.host === host ||
    LOOPBACK_HOSTS.has(url.hostname) ||
    (client !== undefined && URL.parse(client)?.origin === url.origin) ||
    isAllowedBy(url.origin, (await GetCorsConfig()).allowedOrigins)
  );
}

/** Writes a new secret in `.env`, refused while git might commit `.env` or the environment that started the project holds another. */
function writeSecret(): void {
  const risk = projectEnvRisk();
  if (risk) throw refused(`env_${risk}`);
  const secret = randomBytes(SECRET_BYTES).toString("base64url");
  if (shadowing(STUDIO_TOKEN_ENV, secret)) throw refused("secret_outside_env");
  try {
    setEnvironmentVariable(STUDIO_TOKEN_ENV, secret);
  } catch (error) {
    if (error instanceof EnvRefusal) {
      throw refused("write_refused", error.message);
    }
    throw error;
  }
}

/**
 * Whether `address` needs writing in `antelope.config.ts`: not when it holds
 * it already, or when code of the project sets the address the project runs
 * with. Refused when that code sets another, which only the person changes.
 */
function needsAddressWrite(address: string): boolean {
  const written = writtenAddress();
  if (written.kind === "plain") return written.address !== address;
  if (written.kind === "none") return true;
  if (address === studioStagingUrl()) return false;
  throw refused("address_by_hand");
}

/** Writes `address` as `studio.stagingUrl` in `antelope.config.ts`. */
function writeAddress(address: string): void {
  const written = configureProject([
    {
      op: "ConfigureModule",
      id: ownModuleId(),
      entry: { config: { studio: { [STAGING_URL_KEY]: address } } },
    },
  ]);
  if (!written.ok) throw refused("write_refused", errorText(written.error));
}

/**
 * The routes of the Studio's **Connect a staging…** window, in development,
 * for the platform owner alone, from the dashboard alone: what is set, the
 * write of the address in `antelope.config.ts` and of a new secret in `.env`,
 * and the secret to copy onto the staging. The test of the connection is the
 * fetch itself, `GET /api/mockup/:name/staging/feedback`.
 */
export function registerStagingConnectRoutes() {
  class MockupStagingConnectController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    /** Refuses the caller who is not the platform owner, or calls from another site's page. */
    async assertOwnerFromDashboard(rawName: string): Promise<void> {
      await this.assertOwner();
      const { origin, host } = this.requestContext.rawRequest.headers;
      if (!(await isDashboardOrigin(origin, host))) {
        throw new HTTPResult(HTTP_FORBIDDEN, {
          message: "$dms.refusals.mockup.staging_other_site",
        });
      }
      nameOf(rawName);
    }

    @Get(":name/staging/connection")
    async connection(
      @Parameter("name") rawName: string,
    ): Promise<StagingConnection> {
      await this.assertOwnerFromDashboard(rawName);
      const address = plainAddress() ?? studioStagingUrl();
      const envRisk = projectEnvRisk();
      return {
        isSet: studioStagingUrl() !== undefined,
        ...(address !== undefined && { address }),
        secret: secretState(),
        ...(envRisk !== undefined && { envRisk }),
        restartNeeded: isRestartNeeded(),
      };
    }

    /**
     * Writes the staging's address, and a secret when none is set or
     * `newSecret` asks to replace the one set. The address goes in
     * `antelope.config.ts`, the secret in `.env` alone; when the
     * configuration refuses the address, `.env` goes back as it was.
     */
    @Put(":name/staging/connection")
    async connect(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<{ restartNeeded: boolean }> {
      await this.assertOwnerFromDashboard(rawName);
      if (!isBuilderEnabled(true)) throw refused("builder_off");
      const request = readBody(connectSchema, body);
      const address = addressOf(request.address);
      if (address === undefined) throw refused("address_invalid");
      const secret = secretState();
      if (secret === "short" && !request.newSecret) {
        throw refused("secret_short");
      }
      const writesAddress = needsAddressWrite(address);
      const before = envFileText();
      const makesSecret = secret === "none" || request.newSecret === true;
      if (makesSecret) writeSecret();
      try {
        if (writesAddress) writeAddress(address);
      } catch (error) {
        if (makesSecret) restoreProjectEnv(before);
        throw error;
      }
      return { restartNeeded: isRestartNeeded() };
    }

    /** The secret the project starts with, for the owner to copy onto the staging. */
    @Post(":name/staging/connection/secret")
    async secret(
      @Parameter("name") rawName: string,
    ): Promise<{ secret: string }> {
      await this.assertOwnerFromDashboard(rawName);
      const secret = currentSecret();
      if (secret === undefined) throw refused("no_secret");
      return { secret };
    }
  }
  return MockupStagingConnectController;
}
