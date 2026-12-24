import {
  Controller,
  HTTPResult,
  JSONBody,
  Post,
} from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { Logging } from "@antelopejs/interface-core/logging";
import { AuthRawUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { registrationOwners } from "@antelopejs/interface-dms/internal/registration-owner";
import { z } from "zod";
import { AttemptLimiter, findPageByFullId } from "../utils";
import { validateFields } from "../validation";

const HTTP_NO_CONTENT = 204;
const HTTP_TOO_MANY_REQUESTS = 429;

const MAX_BODY_BYTES = 2048;
const MAX_NAME_LENGTH = 200;
const REPORTS_PER_USER = 30;
const REPORT_WINDOW_MS = 60_000;
const MAX_TRACKED_USERS = 10_000;
const MAX_LOGGED_REPORTS = 1000;

const reportSchema = z.object({
  page: z.string().max(MAX_NAME_LENGTH),
  component: z.string().max(MAX_NAME_LENGTH),
});

const userReports = new AttemptLimiter(
  REPORTS_PER_USER,
  REPORT_WINDOW_MS,
  MAX_TRACKED_USERS,
);

const loggedReports = new Set<string>();

function isFirstReport(page: string, component: string): boolean {
  const report = JSON.stringify([page, component]);
  if (loggedReports.has(report)) return false;
  loggedReports.add(report);
  for (const oldest of loggedReports) {
    if (loggedReports.size <= MAX_LOGGED_REPORTS) break;
    loggedReports.delete(oldest);
  }
  return true;
}

const UNPRINTABLE = /[\p{C}\p{Zl}\p{Zp}]/gu;

function quotedOnOneLine(text: string): string {
  return JSON.stringify(text).replace(
    UNPRINTABLE,
    (character) => `\\u{${character.codePointAt(0)?.toString(16)}}`,
  );
}

export class UnknownComponentsController extends Controller(
  "/api/unknown-components",
) {
  @Post("/")
  report(
    @AuthRawUser() user: User,
    @JSONBody(MAX_BODY_BYTES) body: unknown,
  ): HTTPResult {
    const now = Date.now();
    assert(
      !userReports.isBlocked(user._id, now),
      HTTP_TOO_MANY_REQUESTS,
      "error.rate_limited",
    );
    userReports.recordFailure(user._id, now);
    const { page, component } = validateFields(body, reportSchema);
    const registered = findPageByFullId(page);
    if (registered && isFirstReport(page, component)) {
      const owner = registrationOwners.ownerOf(registered);
      Logging.Error(
        `[dms] page "${page}"${owner ? ` of module "${owner}"` : ""} names the component ${quotedOnOneLine(component)}, which the dashboard does not have: its users see a notice in its place. Check the name, and that the frontend module registering it is installed and in the dashboard's build.`,
      );
    }
    return new HTTPResult(HTTP_NO_CONTENT);
  }
}
