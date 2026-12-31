import { HTTPResult } from "@antelopejs/interface-api";
import type { z } from "zod";
import { type MockupName, parseMockupName } from "./model";

export const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
export const HTTP_CONFLICT = 409;

/** What a mockup route can fail to find, each with the translation key its 404 answers. */
const NOT_FOUND_KEYS = {
  mockup: "$dms.refusals.mockup.not_found",
  version: "$dms.refusals.mockup.version_not_found",
  page: "$dms.refusals.mockup.page_not_found",
  fixture: "$dms.refusals.mockup.fixture_not_found",
  rows: "$dms.refusals.mockup.rows_not_found",
  annotation: "$dms.refusals.mockup.annotation_not_found",
  question: "$dms.refusals.mockup.question_not_found",
  build: "$dms.refusals.mockup.build_not_found",
  node: "$dms.refusals.mockup.node_not_found",
  pageNode: "$dms.refusals.mockup.page_node_not_found",
  row: "$dms.refusals.mockup.row_not_found",
  route: "$dms.refusals.mockup.route_not_found",
  lock: "$dms.refusals.mockup.lock_not_found",
  export: "$dms.refusals.mockup.export_not_found",
  capture: "$dms.refusals.mockup.capture_not_found",
  composition: "$dms.refusals.mockup.composition_not_found",
  designSystem: "$dms.refusals.mockup.design_system_not_found",
  connection: "$dms.refusals.mockup.connection_not_found",
} as const;

/** What a mockup route failed to find. */
export type MockupSubject = keyof typeof NOT_FOUND_KEYS;

/** The 404 of a mockup route, its message the translation key of what was not found. */
export function notFound(what: MockupSubject): HTTPResult {
  return new HTTPResult(HTTP_NOT_FOUND, { message: NOT_FOUND_KEYS[what] });
}

/** Refuses any name that is not a mockup directory name, before any path is built. */
export function nameOf(raw: string): MockupName {
  const name = parseMockupName(raw);
  if (!name) throw notFound("mockup");
  return name;
}

/** `raw` as `schema` reads it, or a 404 naming `what`. */
export function checkParam(
  schema: z.ZodType<string>,
  raw: string,
  what: MockupSubject,
): string {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw notFound(what);
  return parsed.data;
}

/** `body` as `schema` reads it, or a 400 with its error message. */
export function readBody<Value>(
  schema: z.ZodType<Value>,
  body: unknown,
): Value {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HTTPResult(HTTP_BAD_REQUEST, { message: parsed.error.message });
  }
  return parsed.data;
}

const SEQ_PATTERN = /^[1-9]\d{0,8}$/;

/** The version number `raw` is, or a 404 for a version: a number with no sign, no zero lead and at most 9 digits. */
export function seqOf(raw: string): number {
  if (!SEQ_PATTERN.test(raw)) throw notFound("version");
  return Number(raw);
}
