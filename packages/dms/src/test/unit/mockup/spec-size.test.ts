import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, constants, openSync } from "node:fs";
import fsPromises, {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { saveSpec } from "../../../mcp/tools";
import { type Json, parseMockupName } from "../../../mockup";
import { readRegularFile } from "../../../utils";
import { budget } from "../../helpers/budgets";
import { htmlParsesDuring } from "../../helpers/mockup";
import { eventually, followEvents } from "../../helpers/mockup-events";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";
import { itOnPosix } from "../../helpers/posix";

const SPEC_LIMIT = 16 * 1024 * 1024;
const FILE_LIMIT = 2 * SPEC_LIMIT;
const ANSWER_MS = 5000;
const HANG_MS = 2000;
const ROWS = 200_000;
const INDENTED_ROWS = 150_000;
const FLAT_VALUES = 3_000_000;
const ANSWERED = { timeout: ANSWER_MS, validateStatus: () => true };

const listSchema = z.object({
  results: z.array(
    z.object({ name: z.string(), unreadable: z.string().optional() }),
  ),
});
const writeSchema = z.object({
  ok: z.boolean(),
  errors: z
    .array(z.object({ path: z.string(), message: z.string() }))
    .default([]),
});
const stateSchema = z.object({
  issues: z.array(z.object({ path: z.string(), message: z.string() })),
  specUnreadable: z.string().optional(),
});
const toolSchema = z.object({
  content: z.array(z.object({ text: z.string() })).min(1),
});

/** A spec that compiles and whose fixture holds `rows` rows: past the cap at {@link ROWS}. */
const grownSpec = (rows: number) => ({
  version: 1,
  title: "Grown",
  pages: [
    {
      id: "customers",
      title: "Customers",
      description: "Every customer.",
      fixtures: {
        rows: Array.from({ length: rows }, (_, index) => ({
          id: index,
          name: `Customer number ${index} with a long enough label`,
          city: "Brussels",
        })),
      },
      tree: [
        {
          id: "table",
          type: "TableView",
          options: {
            caption: "Customers",
            fetchUrl: "fixture:rows",
            columns: { name: { type: "string" }, city: { type: "string" } },
          },
        },
      ],
    },
  ],
});
const SMALL = { version: 1, title: "Fixed", pages: [] };

const SPACE_IDS = ["counter", "handheld", "kiosk"];
const SPACED_PAGES = 300;
const SPACED_ROWS = 490;
/** How long a write and a read of the 12 MB spec may take each: both parse and compile it whole. */
const SPACED = { ...ANSWERED, timeout: 4 * ANSWER_MS };

/** One app of three spaces whose mockups were one each: 300 pages near 12 MB, past the old 8 MB cap, under the cap. */
const spacedSpec = () => {
  const [page] = grownSpec(SPACED_ROWS).pages;
  return {
    version: 1,
    title: "Shop",
    spaces: SPACE_IDS.map((id) => ({ id, title: id })),
    pages: Array.from({ length: SPACED_PAGES }, (_, index) => ({
      ...page,
      id: `customers-${index}`,
      space: SPACE_IDS[index % SPACE_IDS.length],
    })),
  };
};
/** How many cards a page of {@link sketchedSpec} draws: about 40 KB of markup. */
const SKETCH_CARDS = 220;

/** {@link spacedSpec} drawn with sketches: 300 pages of 40 KB of markup, near 12 MB. */
const sketchedSpec = () => ({
  ...spacedSpec(),
  pages: Array.from({ length: SPACED_PAGES }, (_, index) => ({
    id: `sketch-${index}`,
    title: `Sketch ${index}`,
    space: SPACE_IDS[index % SPACE_IDS.length],
    tree: [
      {
        type: "sketch",
        options: {
          html: `<section class="grid">${Array.from(
            { length: SKETCH_CARDS },
            (_, card) =>
              `<div class="card" data-k="${card}"><h3>Card ${card} of page ${index}</h3><p>Some text about item ${card}, long enough to look real.</p><a href="#a${card}">More</a></div>`,
          ).join("\n")}</section>`,
          css: ".grid{display:grid;gap:8px}.card{padding:8px}",
        },
      },
    ],
  })),
});
const savedSchema = z.object({ ok: z.literal(true), digest: z.string() });
/** The most CPU time of the main thread a Studio save of a one-field edit of {@link spacedSpec} or {@link sketchedSpec} may take, from its request to the state the viewer is pushed. */
const SAVE_CPU_MS = budget("mockup", "saveCpuMs");
/** How many HTML parses a Studio save of a one-field edit of {@link spacedSpec} or {@link sketchedSpec} may run: it changes no sketch. */
const SKETCH_PARSES = budget("mockup", "unchangedSketchParsesPerSave");

const spacedStateSchema = z.object({
  issues: z.array(z.object({ path: z.string() })),
  spaces: z.array(z.object({ id: z.string() })),
  pages: z.array(z.object({ id: z.string(), space: z.string() })),
});

/** A spec that compiles and whose fixture row holds `values` numbers: its indented layout is far larger than its compact JSON. */
const flatSpec = (values: number) => ({
  ...grownSpec(1),
  pages: [
    {
      ...grownSpec(1).pages[0],
      fixtures: { rows: [{ id: 0, values: Array<number>(values).fill(0) }] },
    },
  ],
});

const bytes = (text: string) => Buffer.byteLength(text, "utf8");
const compactBytes = (spec: Json) => bytes(JSON.stringify(spec));
const indentedBytes = (spec: Json) =>
  bytes(`${JSON.stringify(spec, null, 2)}\n`);

/** Writes the mockup `name` of `mockups` with a spec one byte past the largest file read. */
async function writeOversized(mockups: string, name: string): Promise<void> {
  const head = JSON.stringify({ version: 1, title: name, pages: [] });
  await mkdir(join(mockups, name), { recursive: true });
  await writeFile(
    join(mockups, name, "spec.json"),
    head + " ".repeat(FILE_LIMIT + 1 - head.length),
  );
}

describe("[unit] a spec past the size cap", () => {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, title: "Desk", pages: [] }),
  );
  let owner: AxiosInstance;
  let mockups: string;

  before(() => {
    const { owner: client, dir } = served();
    owner = client;
    mockups = join(dir, "mockups");
  });

  it("is refused when the AI writes it, with its size and the cap, and leaves no file (fails when the write lands and locks the mockup)", async () => {
    const name = parseMockupName("grown");
    if (!name) throw new Error("no name");
    expect(compactBytes(grownSpec(ROWS))).to.be.above(SPEC_LIMIT);
    const answer = toolSchema.parse(
      await saveSpec(mockups, name, grownSpec(ROWS), { summary: "rows" }),
    );
    const written = writeSchema.parse(JSON.parse(answer.content[0].text));
    expect(written.ok).to.equal(false);
    expect(written.errors[0]?.message).to.match(
      new RegExp(
        `spec.json would be \\d+ bytes, more than the ${SPEC_LIMIT} bytes`,
      ),
    );
    expect(await stat(join(mockups, "grown")).catch(() => undefined)).to.equal(
      undefined,
    );
  });

  it("is refused when the editor writes it, with its size and the cap, and the spec stays as it was (fails when PUT lands it or the request body limit refuses it first)", async () => {
    const before = JSON.stringify(SMALL);
    await writeFile(join(mockups, "desk", "spec.json"), before);
    const put = await owner.put(
      `${MOCKUP_API}/desk/spec`,
      { spec: grownSpec(ROWS) },
      ANSWERED,
    );
    expect(put.status).to.equal(200);
    const written = writeSchema.parse(put.data);
    expect(written.ok).to.equal(false);
    expect(written.errors[0]?.message).to.match(
      new RegExp(
        `spec.json would be \\d+ bytes, more than the ${SPEC_LIMIT} bytes`,
      ),
    );
    expect(await readFile(join(mockups, "desk", "spec.json"), "utf8")).to.equal(
      before,
    );
  });

  it("on disk keeps its mockup listed with why, opens with why, and is written over, refused a copy, and deleted (fails when a route answers 500 or leaves it out)", async () => {
    await writeOversized(mockups, "pastcap");
    const listed = listSchema
      .parse((await owner.get(MOCKUP_API, ANSWERED)).data)
      .results.find(({ name }) => name === "pastcap");
    expect(listed?.unreadable).to.contain(`larger than ${FILE_LIMIT} bytes`);

    const spec = await owner.get(`${MOCKUP_API}/pastcap/spec`, ANSWERED);
    expect(spec.status).to.equal(422);
    const state = await owner.get(`${MOCKUP_API}/pastcap`, ANSWERED);
    expect(state.status).to.equal(200);
    const opened = stateSchema.parse(state.data);
    expect(opened.specUnreadable).to.equal(listed?.unreadable);
    expect(opened.issues.map(({ message }) => message)).to.include(
      listed?.unreadable,
    );

    const copy = await owner.post(
      `${MOCKUP_API}/pastcap/duplicate`,
      {},
      ANSWERED,
    );
    expect(copy.status).to.equal(422);

    const put = await owner.put(
      `${MOCKUP_API}/pastcap/spec`,
      { spec: SMALL },
      ANSWERED,
    );
    expect(writeSchema.parse(put.data).ok).to.equal(true);
    expect(
      (await owner.get(`${MOCKUP_API}/pastcap/spec`, ANSWERED)).status,
    ).to.equal(200);

    await writeOversized(mockups, "pastcap");
    expect(
      (await owner.delete(`${MOCKUP_API}/pastcap`, ANSWERED)).status,
    ).to.equal(200);
    expect(
      await stat(join(mockups, "pastcap")).catch(() => undefined),
    ).to.equal(undefined);
  });

  it("written over by the AI with a small spec (fails when the old spec blocks the repair)", async () => {
    await writeOversized(mockups, "repair");
    const name = parseMockupName("repair");
    if (!name) throw new Error("no name");
    const answer = toolSchema.parse(
      await saveSpec(mockups, name, SMALL, { summary: "repair" }),
    );
    expect(writeSchema.parse(JSON.parse(answer.content[0].text)).ok).to.equal(
      true,
    );
    await rm(join(mockups, "repair"), { recursive: true });
  });

  it("is not the case of a spec linked to another mockup's spec inside mockups/, which reads (fails when only the mockup's own folder is allowed)", async () => {
    await writeFile(join(mockups, "desk", "spec.json"), JSON.stringify(SMALL));
    await mkdir(join(mockups, "shared"), { recursive: true });
    await symlink("../desk/spec.json", join(mockups, "shared", "spec.json"));
    try {
      const { status } = await owner.get(`${MOCKUP_API}/shared/spec`, ANSWERED);
      expect(status).to.equal(200);
    } finally {
      await rm(join(mockups, "shared"), { recursive: true });
    }
  });
});

describe("[unit] a mockup of several spaces", () => {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, title: "Shop", pages: [] }),
  );

  it("of 300 pages and 12 MB is written by the editor and opens with every page in its space (fails at the 8 MB cap)", async () => {
    const { owner } = served();
    const spec = spacedSpec();
    expect(compactBytes(spec)).to.be.within(12e6, SPEC_LIMIT);
    const put = await owner.put(`${MOCKUP_API}/desk/spec`, { spec }, SPACED);
    expect(put.status).to.equal(200);
    expect(writeSchema.parse(put.data)).to.deep.equal({ ok: true, errors: [] });

    const state = spacedStateSchema.parse(
      (await owner.get(`${MOCKUP_API}/desk`, SPACED)).data,
    );
    expect(state.issues).to.deep.equal([]);
    expect(state.spaces.map(({ id }) => id)).to.deep.equal(SPACE_IDS);
    expect(state.pages).to.have.length(SPACED_PAGES);
    expect(state.pages[SPACED_PAGES - 1]).to.deep.include({
      id: `customers-${SPACED_PAGES - 1}`,
      space: "kiosk",
    });
  });

  for (const [drawn, spacedOrSketched] of [
    ["tables", spacedSpec],
    ["sketches", sketchedSpec],
  ] as const) {
    it(`of 300 pages and 12 MB of ${drawn} saves a one-field edit from the Studio within its budget, answer and pushed state included (fails when a save parses, compiles, parses an unchanged sketch or reads the history of the whole spec more often than it needs)`, async () => {
      const { owner, ownerToken } = served();
      const spec = spacedOrSketched();
      const first = await owner.put(
        `${MOCKUP_API}/desk/spec`,
        { spec },
        SPACED,
      );
      const { digest } = savedSchema.parse(first.data);
      const stream = await followEvents("desk", ownerToken);
      try {
        const pushed = (from: number) =>
          stream.frames
            .slice(from)
            .some(({ event }) => event === "state" || event === "patch");
        expect(await eventually(() => pushed(0), SPACED.timeout)).to.equal(
          true,
        );
        const opened = stream.frames.length;
        const started = process.threadCpuUsage();
        const parses = await htmlParsesDuring(async () => {
          const put = await owner.put(
            `${MOCKUP_API}/desk/spec`,
            { spec: { ...spec, title: "Shop, renamed" }, digest },
            SPACED,
          );
          savedSchema.parse(put.data);
          expect(
            await eventually(() => pushed(opened), SPACED.timeout),
          ).to.equal(true);
        });
        const { user, system } = process.threadCpuUsage(started);
        expect(parses).to.be.at.most(SKETCH_PARSES);
        expect((user + system) / 1000).to.be.below(SAVE_CPU_MS);
      } finally {
        stream.close();
      }
    });
  }
});

describe("[unit] the routes that place on a spec past the size cap", () => {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, title: "Desk", pages: [] }),
  );

  it("refuses a comment, a lock and a card image with why, and still answers the kept page images (fails when one of them answers 500)", async () => {
    const { owner, dir, ownerToken } = served();
    await writeOversized(join(dir, "mockups"), "shut");
    const why = `mockups/shut/spec.json is larger than ${FILE_LIMIT} bytes`;
    const base = `${MOCKUP_API}/shut`;
    const viewer = randomUUID();
    const stream = await followEvents("shut", ownerToken, viewer);
    try {
      const path = "/pages/0/tree/0";
      const answers = [
        await owner.post(
          `${base}/annotations`,
          { page: "home", path, offset: { x: 0, y: 0 }, text: "x" },
          ANSWERED,
        ),
        await owner.put(
          `${base}/locks`,
          { viewer, path, digest: "read-before" },
          ANSWERED,
        ),
        await owner.put(
          `${base}/capture?scheme=light&locale=en&page=home&drawing=d&design=d`,
          Buffer.from("image"),
          { ...ANSWERED, headers: { "Content-Type": "image/webp" } },
        ),
        await owner.get(`${base}/captures`, ANSWERED),
      ];

      expect(answers.map(({ status }) => status)).to.deep.equal([
        409, 409, 422, 200,
      ]);
      for (const { data } of answers.slice(0, 3)) {
        expect(JSON.stringify(data)).to.include(why);
      }
    } finally {
      stream.close();
      await rm(join(dir, "mockups", "shut"), { recursive: true });
    }
  });
});

describe("[unit] a spec whose indentation passes the size cap", () => {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, title: "Desk", pages: [] }),
  );
  let owner: AxiosInstance;
  let mockups: string;

  before(() => {
    const { owner: client, dir } = served();
    owner = client;
    mockups = join(dir, "mockups");
  });

  it("is written indented when its compact JSON is under the cap, reads back and copies (fails when the cap counts the indentation)", async () => {
    const spec = grownSpec(INDENTED_ROWS);
    expect(compactBytes(spec)).to.be.below(SPEC_LIMIT);
    expect(indentedBytes(spec)).to.be.above(SPEC_LIMIT);
    const name = parseMockupName("indented");
    if (!name) throw new Error("no name");
    const answer = toolSchema.parse(
      await saveSpec(mockups, name, spec, { summary: "rows" }),
    );
    expect(writeSchema.parse(JSON.parse(answer.content[0].text)).ok).to.equal(
      true,
    );
    const path = join(mockups, "indented", "spec.json");
    expect((await stat(path)).size).to.equal(indentedBytes(spec));

    const read = await owner.get(`${MOCKUP_API}/indented/spec`, ANSWERED);
    expect(read.status).to.equal(200);
    const listed = listSchema
      .parse((await owner.get(MOCKUP_API, ANSWERED)).data)
      .results.find((row) => row.name === "indented");
    expect(listed?.unreadable).to.equal(undefined);

    const copy = await owner.post(
      `${MOCKUP_API}/indented/duplicate`,
      { name: "indented-copy" },
      ANSWERED,
    );
    expect(copy.status).to.equal(200);
    await rm(join(mockups, "indented"), { recursive: true });
    await rm(join(mockups, "indented-copy"), { recursive: true });
  });

  it("is written compact when its indented layout would not read back, and reads (fails when the layout is written past the read ceiling)", async () => {
    const spec = flatSpec(FLAT_VALUES);
    expect(compactBytes(spec)).to.be.below(SPEC_LIMIT);
    expect(indentedBytes(spec)).to.be.above(FILE_LIMIT);
    const name = parseMockupName("flat");
    if (!name) throw new Error("no name");
    const answer = toolSchema.parse(
      await saveSpec(mockups, name, spec, { summary: "values" }),
    );
    expect(writeSchema.parse(JSON.parse(answer.content[0].text)).ok).to.equal(
      true,
    );
    const path = join(mockups, "flat", "spec.json");
    expect((await stat(path)).size).to.equal(compactBytes(spec) + 1);
    const read = await owner.get(`${MOCKUP_API}/flat/spec`, ANSWERED);
    expect(read.status).to.equal(200);
    await rm(join(mockups, "flat"), { recursive: true });
  });

  it("is written by the editor when its compact JSON is under the cap, past the 1 MiB a request body holds by default (fails when the route keeps that default)", async () => {
    const spec = grownSpec(INDENTED_ROWS);
    expect(compactBytes(spec)).to.be.above(1024 * 1024);
    const put = await owner.put(`${MOCKUP_API}/desk/spec`, { spec }, ANSWERED);
    expect(put.status).to.equal(200);
    expect(writeSchema.parse(put.data).ok).to.equal(true);
    expect((await stat(join(mockups, "desk", "spec.json"))).size).to.equal(
      indentedBytes(spec),
    );
  });
});

/** Ends a read blocked on the pipe at `path`, if one is: a writer that opens and closes it sends the end of the file. */
function releaseReader(path: string): void {
  try {
    closeSync(openSync(path, constants.O_WRONLY | constants.O_NONBLOCK));
  } catch {
    return;
  }
}

describe("[unit] a project file swapped for a pipe after it was checked", () => {
  let root: string;

  before(async () => {
    root = await mkdtemp(join(tmpdir(), "dms-swapped-"));
  });
  after(() => rm(root, { recursive: true, force: true }));

  async function readSwapped(): Promise<
    Awaited<ReturnType<typeof readRegularFile>>
  > {
    const path = join(root, "swapped.json");
    await writeFile(path, "{}");
    const { open } = fsPromises;
    let isSwapped = false;
    const swap = (target: string) => {
      if (isSwapped || !target.endsWith("swapped.json")) return;
      isSwapped = true;
      execFileSync("rm", [path]);
      execFileSync("mkfifo", [path]);
    };
    Object.defineProperty(fsPromises, "open", {
      configurable: true,
      writable: true,
      value: (target: string, flags: number) => {
        swap(target);
        return open(target, flags);
      },
    });
    try {
      return await Promise.race([
        readRegularFile(path, [root], 1024),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("the read hung on the pipe")),
            HANG_MS,
          ),
        ),
      ]);
    } finally {
      Object.defineProperty(fsPromises, "open", { value: open });
      releaseReader(path);
      await rm(path, { force: true });
    }
  }

  itOnPosix(
    "refuses a pipe put in place after the checks, just before the file is opened, without waiting on it (fails when the file is read by its checked path instead of the open handle)",
    async () => {
      expect(await readSwapped()).to.deep.equal({
        kind: "refused",
        reason: "is not a regular file",
      });
    },
  );
});
