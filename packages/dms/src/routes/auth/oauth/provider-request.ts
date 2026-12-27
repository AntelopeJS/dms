import { HTTPResult } from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import type { z } from "zod";

const HTTP_BAD_GATEWAY = 502;

/**
 * Asks a login provider, and answers the JSON it sent.
 *
 * @param failureMessage What the 502 answers when the provider cannot be
 * reached, refuses, or sends anything but what `schema` describes
 */
export async function requestProviderJson<T>(
  url: string,
  init: RequestInit,
  schema: z.ZodType<T, unknown>,
  failureMessage: string,
): Promise<T> {
  try {
    const response = await fetch(url, init);
    if (response.ok) return schema.parse(await response.json());
  } catch (error) {
    Logging.Error(`[DMS] no usable answer from ${url}:`, error);
  }
  throw new HTTPResult(HTTP_BAD_GATEWAY, failureMessage);
}
