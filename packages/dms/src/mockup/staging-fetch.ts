import {
  Controller,
  Get,
  HTTPResult,
  Parameter,
} from "@antelopejs/interface-api";
import { z } from "zod";
import { studioStagingUrl } from "../config";
import { MOCKUP_API } from "./fixtures";
import type { MockupName } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { HTTP_CONFLICT, nameOf } from "./refusals";
import { studioToken } from "./staging/token";

const HTTP_BAD_GATEWAY = 502;
/** How long the staging has to answer. */
const FETCH_TIMEOUT_MS = 30_000;
/** The most rows a fetch takes: every member of every workspace writes at most 1000 on a mockup, and a review takes far fewer. */
const MAX_FETCHED = 15_000;
/** The hosts a secret may travel to without `https`: the machine itself. */
export const LOOPBACK_HOSTS: ReadonlySet<string> = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
]);

const number = z.number().finite();

/**
 * A comment, reply or answer of the staging as the development Studio
 * fetches it: the workspace of its author, the id it keeps for good, and
 * when it last changed. Who wrote it stays on the staging.
 */
const fetchedFeedbackSchema = z
  .object({
    workspace: z.string().min(1).max(200),
    id: z.string().min(1).max(200),
    kind: z.enum(["comment", "reply", "answer"]),
    text: z.string().max(8000),
    at: z.iso.datetime({ offset: true }),
    version: number.optional(),
    page: z.string().max(200).optional(),
    x: number.optional(),
    y: number.optional(),
    comment: z.string().max(200).optional(),
    question: number.optional(),
  })
  .strict();
export type FetchedFeedback = z.infer<typeof fetchedFeedbackSchema>;

const fetchedSchema = z.object({
  feedback: z.array(fetchedFeedbackSchema).max(MAX_FETCHED),
});

/** The refusal the staging answers a mockup it does not show with; any other 404 comes from a server that serves no fetch. */
const mockupNotFoundSchema = z.object({
  message: z.literal("$dms.refusals.mockup.not_found"),
});

/** Why the fetch brought nothing, each with the translation key it answers. */
type FetchRefusal =
  | "not_set"
  | "token_short"
  | "not_https"
  | "unreachable"
  | "refused"
  | "missing"
  | "no_mockup";

function refused(reason: FetchRefusal): HTTPResult {
  const status =
    reason === "not_set" || reason === "token_short" || reason === "not_https"
      ? HTTP_CONFLICT
      : HTTP_BAD_GATEWAY;
  return new HTTPResult(status, {
    message: `$dms.refusals.mockup.staging_${reason}`,
  });
}

/** Whether a secret may travel to `url`: over `https`, or to the machine itself. */
export function isSafeStagingUrl(url: URL): boolean {
  return (
    url.protocol === "https:" ||
    (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname))
  );
}

/** `studio.stagingUrl` as a base URL, refused unless a secret may travel to it. */
function stagingBase(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.endsWith("/") ? raw : `${raw}/`);
  } catch {
    throw refused("not_https");
  }
  if (!isSafeStagingUrl(url)) throw refused("not_https");
  return url;
}

/** Why the staging answered 404: it does not show the mockup, or it serves no fetch, as when `DMS_STUDIO_TOKEN` or `studio.staging` is not set there. */
async function notFoundReason(response: Response): Promise<FetchRefusal> {
  const body: unknown = await response.json().catch(() => undefined);
  return mockupNotFoundSchema.safeParse(body).success ? "no_mockup" : "missing";
}

/**
 * Every comment, reply and answer the members of every workspace of the
 * staging wrote on `name`, fetched from `studio.stagingUrl` with the secret
 * `DMS_STUDIO_TOKEN`. It follows no redirect, so the secret goes to that
 * address alone.
 */
export async function fetchStagingFeedback(
  name: MockupName,
): Promise<FetchedFeedback[]> {
  const raw = studioStagingUrl();
  let token: string | undefined;
  try {
    token = studioToken();
  } catch {
    throw refused("token_short");
  }
  if (!raw || !token) throw refused("not_set");
  const url = new URL(
    `api/studio/${encodeURIComponent(name)}/feedback`,
    stagingBase(raw),
  );
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    throw refused("unreachable");
  }
  if (response.status === 401) throw refused("refused");
  if (response.status === 404) throw refused(await notFoundReason(response));
  if (!response.ok) throw refused("unreachable");
  const body = fetchedSchema.safeParse(
    await response.json().catch(() => undefined),
  );
  if (!body.success) throw refused("unreachable");
  return body.data.feedback;
}

/**
 * `GET /api/mockup/:name/staging/feedback`, which the Studio's **Get the
 * staging comments** calls: what the staging's members wrote on the mockup,
 * for the Studio to import as it imports a customer's file. The secret stays
 * on the server; the platform owner alone calls it. `GET /api/mockup/:name/staging`
 * says whether `studio.stagingUrl` is set, which shows the Studio's **Get
 * the staging comments**, and never the address or the secret.
 */
export function registerStagingFetchRoute() {
  class MockupStagingFetchController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Get(":name/staging")
    async staging(
      @Parameter("name") rawName: string,
    ): Promise<{ isSet: boolean }> {
      await this.assertOwner();
      nameOf(rawName);
      return { isSet: studioStagingUrl() !== undefined };
    }

    @Get(":name/staging/feedback")
    async feedback(
      @Parameter("name") rawName: string,
    ): Promise<{ feedback: FetchedFeedback[] }> {
      await this.assertOwner();
      return { feedback: await fetchStagingFeedback(nameOf(rawName)) };
    }
  }
  return MockupStagingFetchController;
}
