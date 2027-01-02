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
import {
  getConfig,
  isBuilderEnabled,
  isStudioDrawing,
  studioStagingUrl,
} from "../config";
import type {
  EnvCommitRisk,
  WrittenStagingUrl,
} from "../implementations/dms-builder/engine";
import { isAgentBearerToken } from "../implementations/dms-auth";
import { MOCKUP_API } from "./fixtures";
import { MockupOwnerController } from "./owner-controller";
import { HTTP_CONFLICT, nameOf, readBody } from "./refusals";
import { isSafeStagingUrl, LOOPBACK_HOSTS } from "./staging-fetch";
import { MIN_TOKEN_LENGTH, STUDIO_TOKEN_ENV } from "./staging/token";

const HTTP_FORBIDDEN = 403;
/** The bytes of a secret the Studio makes: 43 characters once written in base64url. */
const SECRET_BYTES = 32;

type Engine = typeof import("../implementations/dms-builder/engine");

/** The builder engine, loaded at the first call so a start that serves no Studio never loads it. */
function engine(): Promise<Engine> {
  return import("../implementations/dms-builder/engine");
}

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
  /** Whether the Studio draws each version for the staging, which shows only drawn versions: `studio.staging` on in development. */
  isDrawing: boolean;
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

/** The plain address `antelope.config.ts` gives the staging, if any. */
function plainAddress(e: Engine): string | undefined {
  const written = e.writtenStagingUrl();
  return written.kind === "plain" ? written.address : undefined;
}

/** The secret the project starts with: the one of `.env`, unless the environment that started it holds another, which wins over `.env`. */
function currentSecret(e: Engine): string | undefined {
  const fromFile = e.projectVariable(STUDIO_TOKEN_ENV)?.trim();
  if (fromFile && e.shadowing(STUDIO_TOKEN_ENV, fromFile) === undefined) {
    return fromFile;
  }
  return process.env[STUDIO_TOKEN_ENV]?.trim() || undefined;
}

function secretState(e: Engine): SecretState {
  const secret = currentSecret(e);
  if (secret === undefined) return "none";
  return secret.length < MIN_TOKEN_LENGTH ? "short" : "set";
}

/** Whether the running project lacks what `antelope.config.ts` and `.env` now hold. A secret the environment that started it overrides would not load at a restart either. */
function isRestartNeeded(e: Engine): boolean {
  const address = plainAddress(e);
  const secret = e.projectVariable(STUDIO_TOKEN_ENV)?.trim();
  const isAddressStale =
    address !== undefined && address !== studioStagingUrl();
  const isSecretStale =
    !!secret &&
    secret !== process.env[STUDIO_TOKEN_ENV]?.trim() &&
    e.shadowing(STUDIO_TOKEN_ENV, secret) === undefined;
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
 * the api module lets call it. A read with no origin comes from no other
 * site's page; a write needs one, which a browser always sends on it.
 */
async function isDashboardOrigin(
  origin: string | undefined,
  host: string | undefined,
  isWrite: boolean,
): Promise<boolean> {
  if (origin === undefined) return !isWrite;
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
function writeSecret(e: Engine): void {
  const risk = e.projectEnvRisk();
  if (risk) throw refused(`env_${risk}`);
  const secret = randomBytes(SECRET_BYTES).toString("base64url");
  if (e.shadowing(STUDIO_TOKEN_ENV, secret)) {
    throw refused("secret_outside_env");
  }
  try {
    e.setEnvironmentVariable(STUDIO_TOKEN_ENV, secret);
  } catch (error) {
    if (error instanceof e.EnvRefusal) {
      throw refused("write_refused", error.message);
    }
    throw error;
  }
}

/**
 * Whether `address` needs writing in `antelope.config.ts`: not when it holds
 * it already, or when code or a variable of the project sets the address the
 * project runs with. Refused when they set another, which only the person
 * changes.
 */
function needsAddressWrite(
  written: WrittenStagingUrl,
  address: string,
): boolean {
  const running = studioStagingUrl();
  if (written.kind === "plain") return addressOf(written.address) !== address;
  if (written.kind === "none" && running === undefined) return true;
  if (running !== undefined && addressOf(running) === address) return false;
  throw refused("address_by_hand");
}

/** Writes `address` as `studio.stagingUrl` in `antelope.config.ts`. */
function writeAddress(e: Engine, address: string): void {
  const refusal = e.writeStagingUrl(address);
  if (refusal !== undefined) throw refused("write_refused", refusal);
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
    /** Refuses the caller who is not the platform owner, calls with an agent's token, or calls from another site's page. */
    async assertOwnerFromDashboard(
      rawName: string,
      isWrite = false,
    ): Promise<void> {
      await this.assertOwner();
      const { origin, host, authorization } =
        this.requestContext.rawRequest.headers;
      if (
        isAgentBearerToken(authorization) ||
        !(await isDashboardOrigin(origin, host, isWrite))
      ) {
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
      const e = await engine();
      const address = plainAddress(e) ?? studioStagingUrl();
      const envRisk = e.projectEnvRisk();
      return {
        isSet: studioStagingUrl() !== undefined,
        ...(address !== undefined && { address }),
        secret: secretState(e),
        ...(envRisk !== undefined && { envRisk }),
        restartNeeded: isRestartNeeded(e),
        isDrawing: isStudioDrawing(true),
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
      await this.assertOwnerFromDashboard(rawName, true);
      if (!isBuilderEnabled(true)) throw refused("builder_off");
      const request = readBody(connectSchema, body);
      const address = addressOf(request.address);
      if (address === undefined) throw refused("address_invalid");
      const e = await engine();
      const secret = secretState(e);
      if (secret === "short" && !request.newSecret) {
        throw refused("secret_short");
      }
      const writesAddress = needsAddressWrite(e.writtenStagingUrl(), address);
      const before = e.envFileText();
      const makesSecret = secret === "none" || request.newSecret === true;
      if (makesSecret) writeSecret(e);
      try {
        if (writesAddress) writeAddress(e, address);
      } catch (error) {
        if (makesSecret) e.restoreProjectEnv(before);
        throw error;
      }
      return { restartNeeded: isRestartNeeded(e) };
    }

    /** The secret the project starts with, for the owner to copy onto the staging. */
    @Post(":name/staging/connection/secret")
    async secret(
      @Parameter("name") rawName: string,
    ): Promise<{ secret: string }> {
      await this.assertOwnerFromDashboard(rawName, true);
      const secret = currentSecret(await engine());
      if (secret === undefined) throw refused("no_secret");
      return { secret };
    }
  }
  return MockupStagingConnectController;
}
