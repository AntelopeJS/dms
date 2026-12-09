import { readFile, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { join } from "node:path";
import type {
  CategorySummary,
  PageStructure,
} from "@antelopejs/interface-dms-builder";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { jsonObjectSchema, specSchema } from "../../../mockup";
import { registerSession, unregisterSession } from "../../../realtime";
import { getBaseUrl } from "../../helpers/http";
import { stubPages, structureOf } from "../../helpers/live-page";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";
import { userFixture } from "../../helpers/user-fixture";

const SESSION_HEADER = "x-realtime-session";
const POLL_MS = 20;
const BUDGET_MS = 3000;
const SETTLE_MS = 100;

const CATEGORIES: CategorySummary[] = [
  { ref: "pages", displayName: "$menu.section.pages", section: true },
  { ref: "sales", displayName: "Sales", section: true },
];

/** A built page of the app with id `id`, filed in `section` at `order` of its category. */
function built(
  ref: string,
  id: string,
  section: string,
  order: number,
): PageStructure {
  const structure = structureOf(ref, [
    {
      name: "revenue",
      type: "KpiCard",
      config: { title: "Revenue", fetchUrl: "/api/books/revenue" },
    },
  ]);
  return {
    ...structure,
    page: { ...structure.page, id, category: section, section, order },
  };
}

/** A spec as the AI writes it: its own page, none of the app's. */
const AI_SPEC = JSON.stringify({
  version: 1,
  title: "Desk",
  categories: [{ id: "billing", title: "Billing" }],
  pages: [
    {
      id: "clients",
      title: "Clients",
      description: "Lists the clients.",
      category: "billing",
      tree: [],
    },
  ],
});

const live = stubPages(
  [
    built("/orders", "orders", "sales", 1),
    built("/reports", "reports", "pages", 1),
    built("/home", "home", "pages", 0),
  ],
  undefined,
  CATEGORIES,
);

/** How many times the built pages were listed to be added: only adding them reads the categories. */
const addAttempts = (): number =>
  live.reads.filter((read) => read === "listCategories").length;

async function eventually(condition: () => boolean): Promise<boolean> {
  const deadline = Date.now() + BUDGET_MS;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return condition();
}

/** The part of `GET :name/spec` that names who wrote the file. */
const SpecAnswer = z.object({
  writtenBy: z.object({ name: z.string() }).optional(),
});

const FeedFrame = z.object({ type: z.string() });

/** A realtime session, with the type of each feed frame it was sent. */
interface RecordedSession {
  id: string;
  types: string[];
}

let sessionCount = 0;

/** A realtime session of `userId`'s, with the feed frames it is sent. */
function openSession(userId: string): RecordedSession {
  sessionCount += 1;
  const session: RecordedSession = {
    id: `open-session-${sessionCount}`,
    types: [],
  };
  registerSession(session.id, {
    user: userFixture({ _id: userId }),
    connectionId: "open-connection",
    send: (eventName, data) => {
      if (eventName === "feed") session.types.push(FeedFrame.parse(data).type);
    },
    close: async () => {
      unregisterSession(session.id);
    },
  });
  return session;
}

/** Opens `GET :name/events`, waits for its state frame, and closes it. */
function readEventsStream(token: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = "";
    const request = get(
      `${getBaseUrl()}${BASE}/desk/events`,
      {
        headers: {
          "x-antelopejs-namespace": "default",
          Authorization: `Bearer ${token}`,
        },
      },
      (response) => {
        response.on("data", (chunk: Buffer) => {
          received += chunk.toString("utf8");
          if (received.includes("event: state")) {
            request.destroy();
            resolve(received);
          }
        });
      },
    );
    request.once("error", reject);
  });
}

describe("[unit] mockup routes: opening a mockup adds the built pages its spec lacks", () => {
  const served = serveMockupRoutes(AI_SPEC, undefined, live, undefined, true);
  let owner: AxiosInstance;
  let ownerId: string;
  let ownerToken: string;
  let specPath: string;
  const sessions: string[] = [];

  before(() => {
    let dir: string;
    ({ owner, ownerId, ownerToken, dir } = served());
    specPath = join(dir, "mockups", "desk", "spec.json");
  });

  after(() => {
    for (const id of sessions.splice(0)) unregisterSession(id);
  });

  const openOnFeed = (): Promise<RecordedSession> => {
    const session = openSession(ownerId);
    sessions.push(session.id);
    return owner
      .post(
        `${BASE}/desk/events/feed`,
        { feed: "mockup-desk" },
        { headers: { [SESSION_HEADER]: session.id } },
      )
      .then(() => session);
  };

  const pageIdsOnDisk = async (): Promise<string[]> =>
    specSchema
      .parse(
        jsonObjectSchema.parse(JSON.parse(await readFile(specPath, "utf8"))),
      )
      .pages.map(({ id }) => id);

  it("reads the mockup and its events stream without writing spec.json (fails when a GET adds the built pages)", async () => {
    const state = await owner.get(`${BASE}/desk`);
    const stream = await readEventsStream(ownerToken);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

    expect(state.status).to.equal(200);
    expect(stream).to.include("event: state");
    expect(addAttempts()).to.equal(0);
    expect(await readFile(specPath, "utf8")).to.equal(AI_SPEC);
  });

  it("adds the built pages once when two tabs open the mockup through the feed together, and sends them on the feed as a patch (fails when opening the viewer adds none, or two opens add them twice)", async () => {
    const [first, second] = await Promise.all([openOnFeed(), openOnFeed()]);
    const added = await eventually(
      () => addAttempts() === 2 && first.types.includes("patch"),
    );

    expect(added).to.equal(true);
    expect(first.types[0]).to.equal("state");
    expect(second.types[0]).to.equal("state");
    expect(await pageIdsOnDisk()).to.deep.equal([
      "clients",
      "home",
      "reports",
      "orders",
    ]);
  });

  it("writes nothing when a mockup that holds every built page is opened again (fails when each open rewrites spec.json)", async () => {
    const before = await readFile(specPath, "utf8");

    await openOnFeed();
    await eventually(() => addAttempts() === 3);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

    expect(await readFile(specPath, "utf8")).to.equal(before);
  });

  const writerOnDisk = async (): Promise<{ name: string } | undefined> =>
    SpecAnswer.parse((await owner.get(`${BASE}/desk/spec`)).data).writtenBy;

  it("names the opening viewer as the writer of the built pages it added, so its editor shows no notice of a file changed on disk (fails when the viewer's own first-open write reads as an outside change)", async () => {
    expect(await writerOnDisk())
      .to.be.an("object")
      .with.property("name");
  });

  it("names no writer once spec.json is changed from outside, so the editor still shows the notice (fails when every write of the file counts as the viewer's own)", async () => {
    await writeFile(specPath, AI_SPEC);

    expect(await writerOnDisk()).to.equal(undefined);
  });
});
