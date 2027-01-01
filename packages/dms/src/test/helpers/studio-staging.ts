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
  endStagingStudio,
  STUDIO_PERMISSION_ID,
  startStagingStudio,
} from "../../mockup/staging";
import { resetDatabase } from "./db";

export const API = "/api/studio";
export const MOCKUP = "kora";

/** Words only the mockup's own files hold, which the staging must never answer. */
export const TEAM_COMMENT = "TEAM-ONLY: the margins look off";
export const DRAFT_QUESTION = "DRAFT-ONLY: should refunds need approval?";
export const UNSENT_REPLY = "UNSENT-ONLY: we will fix it next week";
export const EXTRA_KEY = "EXTRA-ONLY: a key the prepared file must not carry";

/** The open question's id, as the Studio names a question: the time it was asked, in milliseconds. */
export const OPEN_QUESTION = 1_798_756_648_367;

/** The smallest bytes that read as a WebP picture. */
const WEBP = Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 tiny", "latin1");
export const WEBP_DIGEST = createHash("sha1").update(WEBP).digest("hex");

function preparedFile(version: number) {
  const picture = { thumbnail: WEBP_DIGEST, full: WEBP_DIGEST, height: 800 };
  return {
    id: `export-${version}`,
    mockup: MOCKUP,
    title: "Kora",
    locale: "en",
    replyTo: "",
    exportedOn: "31 December 2026",
    version,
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
    questions: [
      {
        id: OPEN_QUESTION,
        number: "1",
        text: "Who approves a refund?",
        status: "open",
      },
      { id: 2, number: "2", text: "Done?", status: "answered", answer: "Yes" },
    ],
    versions: [],
    conversations: [
      {
        id: "c-earlier",
        page: "sale",
        version: version - 1,
        messages: [
          { from: "customer", text: "The total is wrong" },
          { from: "team", text: "Fixed in this version", outcome: "fixed" },
        ],
      },
    ],
    texts: { add_comment: "Add a comment" },
    teamNotes: EXTRA_KEY,
  };
}

/** The mockup's own files as a development checkout deploys them: its spec, the team's comments, a draft question, a reply not sent, and what it prepared. */
export async function writeMockup(
  mockupsDir: string,
  version: number,
): Promise<void> {
  const folder = join(mockupsDir, MOCKUP);
  await mkdir(join(folder, "staging", "images"), { recursive: true });
  await mkdir(join(folder, "questions"), { recursive: true });
  await writeFile(
    join(folder, "spec.json"),
    JSON.stringify({ version: 1, pages: [] }),
  );
  await writeFile(
    join(folder, "annotations.json"),
    JSON.stringify({
      version: 4,
      annotations: [
        { id: "a-team", status: "open", text: TEAM_COMMENT },
        {
          id: "customer-c-earlier",
          status: "open",
          text: "The total is wrong",
          messages: [
            {
              id: "m1",
              from: "team",
              text: UNSENT_REPLY,
              at: "2026-12-30T10:00:00.000Z",
            },
          ],
        },
      ],
    }),
  );
  await writeFile(
    join(folder, "questions", "3.json"),
    JSON.stringify({ id: 3, status: "draft", text: DRAFT_QUESTION }),
  );
  await writeFile(
    join(folder, "staging", "images", `${WEBP_DIGEST}.webp`),
    WEBP,
  );
  await writeFile(
    join(folder, "staging", "file.json"),
    JSON.stringify(preparedFile(version)),
  );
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

/** Every staging route with a request it takes, so a check reaches each one. */
export const ROUTES = [
  { method: "get", url: API },
  { method: "get", url: `${API}/${MOCKUP}` },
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
    endStagingStudio();
    unregisterStudioPages();
    UnregisterPermission(STUDIO_PERMISSION_ID);
    await rm(served.dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await resetDatabase();
    await rm(join(served.dir, MOCKUP), { recursive: true, force: true });
    await writeMockup(served.dir, 2);
  });
  return served;
}
