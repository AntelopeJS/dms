import { writeFile } from "node:fs/promises";
import { type ClientRequest, get } from "node:http";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { getBaseUrl } from "../../helpers/http";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const POLL_MS = 20;
const BUDGET_MS = 5000;

function specOf(secondTitle: string, extraPage = false) {
  return JSON.stringify({
    version: 1,
    title: "Desk",
    pages: [
      { id: "home", title: "Home", tree: [] },
      { id: "orders", title: secondTitle, tree: [] },
      ...(extraPage ? [{ id: "report", title: "Report", tree: [] }] : []),
    ],
  });
}

const pageSchema = z.object({ id: z.string(), title: z.string() });
const stateSchema = z.object({
  revision: z.number(),
  pages: z.array(pageSchema),
});
const patchSchema = z.object({
  from: z.number(),
  revision: z.number(),
  set: z.record(z.string(), z.unknown()).optional(),
  pages: z
    .object({
      changed: z.array(pageSchema),
      removed: z.array(z.string()),
      order: z.array(z.string()).optional(),
    })
    .optional(),
});

/** One frame of an event stream. */
interface Frame {
  event: string;
  data: string;
}

/** What an open event stream received: its frames as they come, and the request that ends it. */
interface OpenStream {
  request: ClientRequest;
  frames: () => Frame[];
}

function framesOf(text: string): Frame[] {
  return text.split("\n\n").flatMap((block) => {
    const event = /^event: (.*)$/m.exec(block)?.[1];
    const data = /^data: (.*)$/m.exec(block)?.[1];
    return event === undefined || data === undefined ? [] : [{ event, data }];
  });
}

function openStream(token: string): Promise<OpenStream> {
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
        });
        resolve({ request, frames: () => framesOf(received) });
      },
    );
    request.once("error", reject);
  });
}

async function eventually(condition: () => boolean): Promise<boolean> {
  const deadline = Date.now() + BUDGET_MS;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return condition();
}

describe("[unit] mockup routes: the events stream sends a state once, then patches", () => {
  const served = serveMockupRoutes(specOf("Orders"));

  it("sends the whole state on connect and then, for a change to one page, a patch holding that page alone (fails when each change resends every page, or a stream's first frame is a patch)", async () => {
    const { dir, ownerToken } = served();
    const stream = await openStream(ownerToken);
    await eventually(() => stream.frames().length > 0);
    await writeFile(
      join(dir, "mockups", "desk", "spec.json"),
      specOf("Orders, renamed"),
    );
    await eventually(() =>
      stream.frames().some(({ event }) => event === "patch"),
    );
    stream.request.destroy();

    const frames = stream
      .frames()
      .filter(({ event }) => event === "state" || event === "patch");
    const [first, second] = frames;
    const state = stateSchema.parse(JSON.parse(first.data));
    const patch = patchSchema.parse(JSON.parse(second.data));
    expect(frames.map(({ event }) => event)).to.deep.equal(["state", "patch"]);
    expect(state.pages.map(({ id }) => id)).to.deep.equal(["home", "orders"]);
    expect(patch.from).to.equal(state.revision);
    expect(patch.revision).to.be.greaterThan(state.revision);
    expect(patch.pages?.changed).to.deep.equal([
      { id: "orders", title: "Orders, renamed" },
    ]);
    expect(patch.pages?.removed).to.deep.equal([]);
    expect(patch.pages?.order).to.equal(undefined);
    expect(patch.set).to.equal(undefined);
  });

  it("sends the page a change added and the order it came in, and each stream the patch from what it was sent (fails when a later stream is diffed against a state it never got)", async () => {
    const { dir, ownerToken } = served();
    await writeFile(
      join(dir, "mockups", "desk", "spec.json"),
      specOf("Orders"),
    );
    const early = await openStream(ownerToken);
    await eventually(() => early.frames().length > 0);
    await writeFile(
      join(dir, "mockups", "desk", "spec.json"),
      specOf("Orders", true),
    );
    await eventually(() =>
      early.frames().some(({ event }) => event === "patch"),
    );
    const late = await openStream(ownerToken);
    await eventually(() => late.frames().length > 0);
    await writeFile(
      join(dir, "mockups", "desk", "spec.json"),
      specOf("Orders, again", true),
    );
    await eventually(
      () =>
        early.frames().filter(({ event }) => event === "patch").length > 1 &&
        late.frames().some(({ event }) => event === "patch"),
    );
    early.request.destroy();
    late.request.destroy();

    const patches = (stream: OpenStream) =>
      stream
        .frames()
        .filter(({ event }) => event === "patch")
        .map(({ data }) => patchSchema.parse(JSON.parse(data)));
    const [added, renamed] = patches(early);
    const [lateRenamed] = patches(late);
    expect(added.pages?.changed.map(({ id }) => id)).to.deep.equal(["report"]);
    expect(added.pages?.order).to.deep.equal(["home", "orders", "report"]);
    expect(renamed.pages?.changed.map(({ title }) => title)).to.deep.equal([
      "Orders, again",
    ]);
    expect(renamed.pages?.order).to.equal(undefined);
    expect(lateRenamed.pages).to.deep.equal(renamed.pages);
    expect(renamed.from).to.equal(added.revision);
    expect(lateRenamed.from).to.equal(
      stateSchema.parse(
        JSON.parse(
          late.frames().find(({ event }) => event === "state")?.data ?? "",
        ),
      ).revision,
    );
    expect(
      late.frames().find(({ event }) => event === "state")?.data,
    ).to.contain('"id":"report"');
  });
});
