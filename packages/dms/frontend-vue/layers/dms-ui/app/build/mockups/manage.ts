import { isObject, isString } from "#dms-core/app/utils/type-check";
import {
  MOCKUP_LIST_ENDPOINT,
  mockupEndpoint,
  parseMockupList,
} from "../utils/mockup";
import {
  clearMockupCaptures,
  holdsMockupCaptures,
  keepMockupCaptures,
} from "../utils/mockupCaptures";

/** What a new mockup starts from: an empty page, or the example the package ships. */
export type MockupTemplate = "blank" | "example";

/** What a new mockup is made from. */
export interface MockupCreateRequest {
  title: string;
  template: MockupTemplate;
}

/** What a mockup change sends: a new name, a new title, or both. */
export interface MockupRenameRequest {
  name?: string;
  title?: string;
}

type Answer = Parameters<typeof isObject>[0];

/** `$authFetch`, as far as the card menu uses it. */
export type MockupFetch = (
  url: string,
  options: { method: "PATCH" | "POST" | "DELETE"; body?: object },
) => Promise<Answer>;

function readName(answer: Answer): string {
  if (isObject(answer) && answer !== null && !Array.isArray(answer)) {
    const { name } = answer;
    if (isString(name)) return name;
  }
  throw new Error("Unexpected answer from the mockup API");
}

/** Creates a mockup from `request` and answers the name the server gave its folder. */
export async function createMockup(
  fetch: MockupFetch,
  request: MockupCreateRequest,
): Promise<string> {
  return readName(
    await fetch(MOCKUP_LIST_ENDPOINT, { method: "POST", body: request }),
  );
}

/** Renames mockup `name`, and answers the name it has now. The Overview's captures of a mockup that changed name are released, since they are kept by name. */
export async function renameMockup(
  fetch: MockupFetch,
  name: string,
  change: MockupRenameRequest,
): Promise<string> {
  const renamed = readName(
    await fetch(mockupEndpoint(name), { method: "PATCH", body: change }),
  );
  if (renamed !== name) clearMockupCaptures(name);
  return renamed;
}

/** Copies mockup `name` into a draft the server names, and answers that name. */
export async function duplicateMockup(
  fetch: MockupFetch,
  name: string,
): Promise<string> {
  return readName(
    await fetch(mockupEndpoint(name, "/duplicate"), {
      method: "POST",
      body: {},
    }),
  );
}

/** Deletes the folder of mockup `name`, and releases the Overview's captures of it. */
export async function deleteMockup(
  fetch: MockupFetch,
  name: string,
): Promise<void> {
  await fetch(mockupEndpoint(name), { method: "DELETE" });
  clearMockupCaptures(name);
}

/**
 * Releases the Overview's captures of every mockup the full `GET /api/mockup`
 * list no longer names: one deleted or renamed through MCP or on disk while
 * its viewer was closed. Reads nothing while this tab holds no capture, and
 * releases nothing when the list cannot be read.
 */
export async function releaseVanishedMockupCaptures(
  fetch: (url: string) => Promise<Answer>,
): Promise<void> {
  if (!holdsMockupCaptures()) return;
  try {
    const list = parseMockupList(await fetch(MOCKUP_LIST_ENDPOINT));
    if (list) keepMockupCaptures(list.map((mockup) => mockup.name));
  } catch {
    return;
  }
}
