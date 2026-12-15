import { mkdir, writeFile } from "node:fs/promises";
import { type ClientRequest, get, type IncomingMessage } from "node:http";
import { join } from "node:path";
import { mock } from "node:test";
import { expect } from "chai";
import type { AxiosInstance } from "axios";
import { z } from "zod";
import { closeMockupStreams, type MockupEngine } from "../../../mockup";
import { getBaseUrl } from "../../helpers/http";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const ORDERS = [
  { _id: "o1", customer: "Acme", total: 120, status: "paid" },
  { _id: "o2", customer: "Brightline", total: 480, status: "pending" },
  { _id: "o3", customer: "Corvid", total: 75, status: "paid" },
  { _id: "o4", customer: "Delta Acme", total: 310, status: "refunded" },
  { _id: "o5", customer: "Evergreen", total: 220, status: "pending" },
];

const SPEC = JSON.stringify({
  version: 1,
  pages: [
    {
      id: "home",
      title: "Home",
      fixtures: {
        orders: ORDERS,
        revenue: { value: 9 },
        none: [],
        label: "Weekly",
      },
      tree: [{ type: "KpiCard", options: { title: "Revenue" } }],
    },
  ],
});

const annotationSchema = z.object({
  id: z.string(),
  status: z.enum(["open", "resolved"]),
  text: z.string(),
  resolvedAt: z.string().optional(),
});

const placeSchema = z.object({ page: z.string(), path: z.string() });
const OFFSET = { x: 0.5, y: 0.5 };
const idsListSchema = z.object({
  annotations: z.array(z.object({ id: z.string() })),
});
const placesSchema = z.object({ annotations: z.array(placeSchema) });

const specSourceSchema = z.object({
  digest: z.string(),
  spec: z.object({
    pages: z.array(z.object({ tree: z.array(z.unknown()) })),
  }),
});

describe("[unit] mockup routes: listing and fixtures", () => {
  const served = serveMockupRoutes(SPEC);
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("lists the mockups at the API root as the rows of a source table", async () => {
    const listed = await owner.get(BASE);

    expect(listed.status).to.equal(200);
    expect(listed.data).to.have.property("total", 1);
    expect(listed.data).to.have.nested.property("results[0].name", "desk");
  });

  it("answers an add form's row as sent and an edit form's row with its changes, and keeps neither (fails when a mockup form cannot save and stays open)", async () => {
    const fixture = `${BASE}/desk/pages/home/fixtures/orders`;
    const added = await owner.put(`${fixture}/rows`, {
      customer: "Fable",
      total: 5,
    });
    const edited = await owner.put(`${fixture}/rows?id=o2`, { total: 999 });
    const keyed = await owner.put(`${fixture}/rows?id=Corvid&key=customer`, {
      status: "refunded",
    });
    const after = await owner.get(fixture);

    expect(added.data).to.deep.equal({ customer: "Fable", total: 5 });
    expect(edited.data).to.deep.equal({ ...ORDERS[1], total: 999 });
    expect(keyed.data).to.deep.equal({ ...ORDERS[2], status: "refunded" });
    expect(after.data).to.deep.equal(ORDERS);
  });

  it("serves a fixture as JSON, takes a save over rows or over a record as a new ResourceForm sends it, and refuses one over a fixture that is neither (fails when a fixture is not served as it is written, a record's save is refused, or a save over a fixture of no rows and no record is taken)", async () => {
    const fixtures = `${BASE}/desk/pages/home/fixtures`;
    const fixture = await owner.get(`${fixtures}/revenue`);
    const overRecord = await owner.put(`${fixtures}/revenue/rows`, {
      value: 1,
    });
    const overText = await owner.put(`${fixtures}/label/rows`, { value: 1 });

    expect(fixture.data).to.deep.equal({ value: 9 });
    expect(overRecord.data).to.deep.equal({ value: 1 });
    expect(overText.status).to.equal(404);
  });

  it("answers no row route of a fixture: the frame reads its rows from the page's batch (fails when a route that lists, searches or reads one row of a fixture stands again)", async () => {
    const fixture = `${BASE}/desk/pages/home/fixtures/orders`;
    const answers = await Promise.all(
      ["rows", "rows/list", "record?id=o1", "rows/get?id=o1"].map(
        async (suffix) => (await owner.get(`${fixture}/${suffix}`)).status,
      ),
    );

    expect(answers).to.deep.equal([404, 404, 404, 404]);
  });

  it("answers a form's record at /first: the first row of a fixture's rows, an empty record while it holds none, and 404 for a fixture that is no rows (fails when /first answers the rows, or a record for a fixture of no rows)", async () => {
    const fixtures = `${BASE}/desk/pages/home/fixtures`;
    const first = await owner.get(`${fixtures}/orders/first`);
    const empty = await owner.get(`${fixtures}/none/first`);
    const record = await owner.get(`${fixtures}/revenue/first`);

    expect(first.data).to.deep.equal(ORDERS[0]);
    expect(empty.data).to.deep.equal({});
    expect(record.status).to.equal(404);
  });
});

describe("[unit] mockup routes: annotations", () => {
  const served = serveMockupRoutes(SPEC);
  let owner: AxiosInstance;
  let base: string;

  before(() => {
    ({ owner, dir: base } = served());
  });

  it("refuses an annotation on a page or node the spec does not have", async () => {
    const note = { text: "Somewhere", offset: OFFSET };
    const ghostPage = await owner.post(`${BASE}/desk/annotations`, {
      ...note,
      page: "ghost",
      path: "/pages/0/tree/0",
    });
    const ghostNode = await owner.post(`${BASE}/desk/annotations`, {
      ...note,
      page: "home",
      path: "/pages/9/tree/9",
    });

    expect([ghostPage.status, ghostNode.status]).to.deep.equal([404, 404]);
  });

  it("creates an annotation, then resolves it with PATCH", async () => {
    const created = await owner.post(`${BASE}/desk/annotations`, {
      page: "home",
      path: "/pages/0/tree/0",
      text: "Move the KPI left",
      offset: OFFSET,
    });
    const { id } = annotationSchema.parse(created.data);
    const resolved = await owner.patch(`${BASE}/desk/annotations/${id}`, {
      status: "resolved",
    });
    const refused = await owner.post(`${BASE}/desk/annotations`, {
      page: "home",
      path: "no-pointer",
      text: "",
    });
    const listed = await owner.get(`${BASE}/desk/annotations`);

    expect(annotationSchema.parse(resolved.data).status).to.equal("resolved");
    expect(annotationSchema.parse(resolved.data).resolvedAt).to.be.a("string");
    expect(refused.status).to.equal(400);
    expect(listed.data).to.deep.equal({ annotations: [resolved.data] });
  });

  it("serves a note where its block is after a whole-spec write moved it, and answers a spec that does not parse with 409 (fails when notes keep the pointer they were posted with)", async () => {
    const sketch = (html: string) => ({
      type: "sketch",
      options: { html, height: 80 },
    });
    const shelf = (...tree: unknown[]) => ({
      version: 1,
      pages: [{ id: "home", title: "Home", tree }],
    });
    await mkdir(join(base, "mockups", "shelf"), { recursive: true });
    await writeFile(
      join(base, "mockups", "shelf", "spec.json"),
      JSON.stringify(shelf(sketch("a"), sketch("b"))),
    );

    const posted = await owner.post(`${BASE}/shelf/annotations`, {
      page: "home",
      path: "/pages/0/tree/1",
      text: "About b",
      offset: OFFSET,
    });
    const source = specSourceSchema.parse(
      (await owner.get(`${BASE}/shelf/spec`)).data,
    );
    const [first, second] = source.spec.pages[0].tree;
    const written = await owner.put(`${BASE}/shelf/spec`, {
      spec: shelf(sketch("new"), first, second),
      digest: source.digest,
    });
    const listed = await owner.get(`${BASE}/shelf/annotations`);
    await writeFile(join(base, "mockups", "shelf", "spec.json"), "{ not json");
    const refused = await owner.post(`${BASE}/shelf/annotations`, {
      page: "home",
      path: "/pages/0/tree/0",
      text: "Anywhere",
      offset: OFFSET,
    });

    expect(posted.status).to.equal(200);
    expect(placeSchema.parse(posted.data)).to.deep.equal({
      page: "home",
      path: "/pages/0/tree/1",
    });
    expect(written.status).to.equal(200);
    expect(
      placesSchema.parse(listed.data).annotations.map(({ path }) => path),
    ).to.deep.equal(["/pages/0/tree/2"]);
    expect(refused.status).to.equal(409);
  });
});

describe("[unit] mockup routes: moving and deleting pins", () => {
  const served = serveMockupRoutes(SPEC);
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("moves a pin with PATCH place, onto the page or back on a block, and refuses an offset out of the box (fails when PATCH ignores place)", async () => {
    const created = await owner.post(`${BASE}/desk/annotations`, {
      page: "home",
      path: "/pages/0/tree/0",
      text: "Pin me",
      offset: OFFSET,
    });
    const { id } = annotationSchema.parse(created.data);
    const onPage = await owner.patch(`${BASE}/desk/annotations/${id}`, {
      place: { page: "home", offset: { x: 0.1, y: 0.9 } },
    });
    const outside = await owner.patch(`${BASE}/desk/annotations/${id}`, {
      place: { page: "home", offset: { x: 1.5, y: 0 } },
    });
    const nowhere = await owner.patch(`${BASE}/desk/annotations/${id}`, {
      place: { page: "home", path: "/pages/0/tree/4", offset: OFFSET },
    });

    expect(onPage.status).to.equal(200);
    expect(onPage.data).to.include({ page: "home" });
    expect(onPage.data).to.not.have.property("path");
    expect(onPage.data).to.deep.include({
      anchor: { page: "home" },
      offset: { x: 0.1, y: 0.9 },
    });
    expect([outside.status, nowhere.status]).to.deep.equal([400, 404]);
  });

  it("deletes a pin with DELETE, then answers 404 for it (fails when the route only resolves it)", async () => {
    const created = await owner.post(`${BASE}/desk/annotations`, {
      page: "home",
      text: "On the page",
      offset: OFFSET,
    });
    const { id } = annotationSchema.parse(created.data);

    const deleted = await owner.delete(`${BASE}/desk/annotations/${id}`);
    const again = await owner.delete(`${BASE}/desk/annotations/${id}`);
    const listed = idsListSchema.parse(
      (await owner.get(`${BASE}/desk/annotations`)).data,
    );

    expect([created.status, deleted.status, again.status]).to.deep.equal([
      200, 200, 404,
    ]);
    expect(deleted.data).to.deep.equal({ id });
    expect(listed.annotations.map((note) => note.id)).to.not.include(id);
  });
});

describe("[unit] mockup routes: events", () => {
  const served = serveMockupRoutes(SPEC);
  let owner: AxiosInstance;
  let ownerToken: string;
  let engine: MockupEngine;
  let base: string;

  before(() => {
    ({ owner, ownerToken, engine, dir: base } = served());
  });

  it("answers 404 for the events of a mockup that does not exist", async () => {
    const missing = await owner.get(`${BASE}/nope/events`);

    expect(missing.status).to.equal(404);
  });

  it("streams the state on connect and ends the stream when the engine stops", async () => {
    const { response, firstChunk } = await openEvents(
      "desk/events",
      ownerToken,
    );
    const ended = new Promise<void>((resolve) => {
      response.once("end", resolve);
    });
    let received = firstChunk;
    response.on("data", (chunk: Buffer) => {
      received += chunk.toString("utf8");
    });
    response.resume();
    const sawState = await waitFor(
      () => received.includes("event: state\ndata: "),
      CREATED_BUDGET_MS,
    );

    closeMockupStreams(engine);
    await ended;

    expect(sawState).to.equal(true);
    expect(engine.streams.size).to.equal(0);
  });

  it("streams a created event for a mockup made after the stream opened, and none for the ones there (fails a stream that replays the list)", async () => {
    const { request, response } = await openEvents(
      "events/created",
      ownerToken,
    );
    const frames: string[] = [];
    response.on("data", (chunk: Buffer) => frames.push(chunk.toString("utf8")));
    response.resume();
    await mkdir(join(base, "mockups", "fresh"), { recursive: true });
    await writeFile(
      join(base, "mockups", "fresh", "spec.json"),
      JSON.stringify({ version: 1, title: "Fresh", pages: [] }),
    );

    const seen = await waitFor(
      () => frames.join("").includes("event: created"),
      CREATED_BUDGET_MS,
    );
    request.destroy();

    expect(seen).to.equal(true);
    expect(frames.join("")).to.contain(
      'event: created\ndata: {"name":"fresh","title":"Fresh"}',
    );
    expect(frames.join("")).to.not.contain('"name":"desk"');
  });

  for (const path of ["desk/events", "events/created"]) {
    it(`writes a frame on ${path} before undici's body timeout cuts a quiet stream (fails when a mockup nobody edits gets nothing after its hello, which the dev dashboard's proxy drops every 5 minutes and the canvas covers with its reconnecting state)`, async () => {
      mock.timers.enable({ apis: ["setInterval"] });
      try {
        const { request, response } = await openEvents(path, ownerToken);
        const frames: string[] = [];
        response.on("data", (chunk: Buffer) =>
          frames.push(chunk.toString("utf8")),
        );
        response.resume();

        mock.timers.tick(UNDICI_BODY_TIMEOUT_MS - 1);
        const kept = await waitFor(() =>
          frames.join("").includes(": keepalive\n\n"),
        );
        request.destroy();

        expect(kept).to.equal(true);
      } finally {
        mock.timers.reset();
      }
    });
  }

  it("releases a stream and its watch once the client goes away", async () => {
    const clients = await Promise.all([
      openEvents("desk/events", ownerToken),
      openEvents("desk/events", ownerToken),
    ]);
    expect(engine.streams.size).to.equal(2);

    clients.forEach(({ request }) => request.destroy());
    const released = await waitFor(() => engine.streams.size === 0);
    await writeFile(join(base, "mockups", "desk", "spec.json"), SPEC);

    expect(released).to.equal(true);
    expect(engine.store.isWatching()).to.equal(false);
  });
});

interface OpenEvents {
  request: ClientRequest;
  response: IncomingMessage;
  firstChunk: string;
}

/** Opens an event stream, `<mockup>/events` or `events/created`, over HTTP as `token`'s user and reads its first frame. */
function openEvents(path: string, token: string): Promise<OpenEvents> {
  return new Promise((resolve, reject) => {
    const request = get(
      `${getBaseUrl()}${BASE}/${path}`,
      {
        headers: {
          "x-antelopejs-namespace": "default",
          Authorization: `Bearer ${token}`,
        },
      },
      (response) => {
        response.once("data", (chunk: Buffer) => {
          response.pause();
          resolve({ request, response, firstChunk: chunk.toString("utf8") });
        });
      },
    );
    request.once("error", reject);
  });
}

const UNDICI_BODY_TIMEOUT_MS = 300_000;
const RELEASE_POLL_MS = 20;
const RELEASE_BUDGET_MS = 1000;
const CREATED_BUDGET_MS = 3000;

/** Whether `condition` holds within `budget` ms, a second by default. */
async function waitFor(
  condition: () => boolean,
  budget = RELEASE_BUDGET_MS,
): Promise<boolean> {
  const deadline = Date.now() + budget;
  while (!condition() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, RELEASE_POLL_MS));
  }
  return condition();
}
