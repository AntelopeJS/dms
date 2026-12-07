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

/** What dms-database may do with the connection a mockup is drawn over. */
export type MockupAccess = "read" | "read-write";

/** The dms-database connection a new mockup is drawn over, by its id. */
export interface MockupConnection {
  id: string;
  access: MockupAccess;
}

/** A file attached to a new mockup: its name, and its content as base64 without a `data:` prefix. */
export interface MockupReference {
  name: string;
  data: string;
}

/** What a new mockup is made from: a title, and optionally the connection and the files it is drawn from. */
export interface MockupCreateRequest {
  title: string;
  connection?: MockupConnection;
  references?: MockupReference[];
}

/** What the server made: the name of the mockup's folder, and the project-root-relative path of each reference it stored. */
export interface MockupCreated {
  name: string;
  references: string[];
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

function readCreated(answer: Answer): MockupCreated {
  const name = readName(answer);
  if (isObject(answer) && answer !== null) {
    const { references } = answer;
    if (Array.isArray(references) && references.every(isString)) {
      return { name, references };
    }
  }
  return { name, references: [] };
}

/** Creates a mockup from `request` and answers the name the server gave its folder, and the paths of the references it stored. */
export async function createMockup(
  fetch: MockupFetch,
  request: MockupCreateRequest,
): Promise<MockupCreated> {
  return readCreated(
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
