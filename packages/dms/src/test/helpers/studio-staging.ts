import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { getRegisteredRouteHandlers } from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import {
  internal as pageInterfaceInternal,
  PageMetadata,
} from "@antelopejs/interface-dms/page";
import { UnregisterPermission } from "@antelopejs/interface-dms/permissions";
import {
  historyDirectory,
  type JsonObject,
  keepPicture,
  type MockupQuestion,
  type MockupVersion,
  readIdentifiedVersions,
  recordVersion,
  versionDigest,
} from "../../mockup";
import {
  endStagingStudio,
  STUDIO_PERMISSION_ID,
  startStagingStudio,
} from "../../mockup/staging";
import { resetDatabase } from "./db";
import { nameOf } from "./mockup-history";

export const API = "/api/studio";
export const MOCKUP = "kora";
const KORA = nameOf(MOCKUP);

/** Words only the mockup's own files hold, which the staging must never answer. */
export const TEAM_COMMENT = "TEAM-ONLY: the margins look off";
export const DRAFT_QUESTION = "DRAFT-ONLY: should refunds need approval?";
export const PROPOSED_REPLY = "PROPOSED-ONLY: we will fix it next week";
export const VERSION_SUMMARY = "SUMMARY-ONLY: reworked the sale page";
export const EXTRA_KEY = "EXTRA-ONLY: a key no view may carry";

/** The open question's id, as the Studio names a question: the time it was asked, in milliseconds. */
export const OPEN_QUESTION = 1_798_756_648_367;

/** The smallest bytes that read as a WebP picture. */
const WEBP = Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 tiny", "latin1");
export const WEBP_DIGEST = createHash("sha1").update(WEBP).digest("hex");

const picture = { thumbnail: WEBP_DIGEST, full: WEBP_DIGEST, height: 800 };

/** The spec of version `number`: one page with one state, under a title of its own. */
const specOf = (number: number): JsonObject => ({
  version: 1,
  title: `Kora ${number}`,
  pages: [{ id: "sale", title: "Sale", tree: [] }],
});

/** The view of `version` as the Studio draws it, with a key no view holds. */
function viewOf(id: number, version: MockupVersion, content: string) {
  return {
    id,
    content,
    at: version.at,
    title: `Kora ${version.seq}`,
    pages: [
      {
        id: "sale",
        title: "Sale",
        picture,
        states: [
          {
            id: "sale~refused",
            title: "Card refused",
            stateOf: "Sale",
            picture,
          },
        ],
      },
    ],
    diagram: { frames: [], sections: [], arrows: [] },
    spaces: [],
    flows: [],
    keys: {},
    teamNotes: EXTRA_KEY,
  };
}

/**
 * The history of the mockup as a development checkout deploys it: version 1
 * made before the Studio drew versions, without a view; versions 2 to
 * `shown` drawn whole; and one more whose view a commit caught before it
 * was drawn again, so the staging shows version `shown`. Each version was
 * written by the AI with a summary of the team's.
 */
async function writeHistory(mockupsDir: string, shown: number): Promise<void> {
  for (let number = 1; number <= shown + 1; number += 1) {
    await recordVersion(mockupsDir, KORA, specOf(number), {
      by: "ai",
      summary: VERSION_SUMMARY,
      at: new Date(Date.UTC(2026, 11, number)),
    });
  }
  const folder = historyDirectory(mockupsDir, KORA);
  await keepPicture(folder, WEBP);
  const versions = await readIdentifiedVersions(mockupsDir, KORA);
  for (const { id, version } of versions.slice(1)) {
    const content =
      version.seq > shown ? "0".repeat(40) : versionDigest(version);
    await mkdir(join(folder, "views"), { recursive: true });
    await writeFile(
      join(folder, "views", `${id}.json`),
      JSON.stringify(viewOf(id, version, content)),
    );
  }
}

/** The mockup's own files as a development checkout deploys them: its spec, its history, the team's comment, a draft question and a reply the AI proposes. */
export async function writeMockup(
  mockupsDir: string,
  shown: number,
): Promise<void> {
  const folder = join(mockupsDir, MOCKUP);
  await mkdir(join(folder, "questions"), { recursive: true });
  await writeFile(join(folder, "spec.json"), JSON.stringify(specOf(shown + 1)));
  await writeHistory(mockupsDir, shown);
  const at = "2026-12-30T10:00:00.000Z";
  const onSale = { anchor: { page: "sale" }, offset: { x: 0, y: 0 } };
  await writeFile(
    join(folder, "annotations.json"),
    JSON.stringify({
      version: 4,
      annotations: [
        {
          id: "a-team",
          ...onSale,
          status: "open",
          text: TEAM_COMMENT,
          createdAt: at,
        },
        {
          id: "customer-c-earlier",
          ...onSale,
          status: "open",
          text: "The total is wrong",
          createdAt: at,
          messages: [
            {
              id: "m1",
              from: "team",
              text: "Fixed in this version",
              at,
              outcome: "fixed",
            },
          ],
          proposal: { text: PROPOSED_REPLY, outcome: "planned", at },
        },
      ],
    }),
  );
  const question = (id: number, fields: Partial<MockupQuestion>) =>
    writeFile(
      join(folder, "questions", `${id}.json`),
      JSON.stringify({ id, by: "team", createdAt: at, ...fields }),
    );
  await question(OPEN_QUESTION, {
    number: "1",
    text: "Who approves a refund?",
    status: "open",
  });
  await question(2, {
    number: "2",
    text: "Done?",
    status: "answered",
    answers: [{ text: "Yes", by: "customer", at, question: "Done?" }],
  });
  await question(3, {
    number: "3",
    text: DRAFT_QUESTION,
    status: "draft",
    by: "ai",
  });
}

/** Every file under `folder`, by its path, with the digest of its bytes. */
export async function snapshot(
  folder: string,
): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const entry of await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[relative(folder, path)] = createHash("sha1")
      .update(await readFile(path))
      .digest("hex");
  }
  return files;
}

function unregisterStudioPages(): void {
  for (const { handler } of getRegisteredRouteHandlers()) {
    const { pageInfo } = GetMetadata(handler.controller, PageMetadata);
    if (pageInfo?.fullSlug.startsWith("/studio")) {
      pageInterfaceInternal.RegisterPage.unregister(pageInfo);
    }
  }
}

/** Takes the staging Studio down: its routes, its pages and its permission. */
export function stopStagingStudio(): void {
  endStagingStudio();
  unregisterStudioPages();
  UnregisterPermission(STUDIO_PERMISSION_ID);
}

/** Every staging route with a request it takes, so a check reaches each one. */
export const ROUTES = [
  { method: "get", url: API },
  { method: "get", url: `${API}/${MOCKUP}` },
  { method: "get", url: `${API}/${MOCKUP}/versions/1` },
  { method: "get", url: `${API}/${MOCKUP}/images/${WEBP_DIGEST}` },
  {
    method: "put",
    url: `${API}/${MOCKUP}/comments/comment-1`,
    body: { page: "sale", x: 10, y: 20, text: "Hi" },
  },
  { method: "delete", url: `${API}/${MOCKUP}/comments/comment-1` },
  {
    method: "put",
    url: `${API}/${MOCKUP}/replies/reply-0001`,
    body: { comment: "c-earlier", text: "Thanks" },
  },
  {
    method: "put",
    url: `${API}/${MOCKUP}/answers/${OPEN_QUESTION}`,
    body: { text: "Anna" },
  },
] as const;

/** Serves the staging Studio around a describe, on the mockup deployed afresh at version 2 for each test, from the folder `served.dir`. */
export function serveStagingStudio() {
  const served = { dir: "" };
  before(async () => {
    served.dir = await mkdtemp(join(tmpdir(), "dms-studio-staging-"));
    startStagingStudio(served.dir);
  });
  after(async () => {
    stopStagingStudio();
    await rm(served.dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await resetDatabase();
    await rm(join(served.dir, MOCKUP), { recursive: true, force: true });
    await writeMockup(served.dir, 2);
  });
  return served;
}
