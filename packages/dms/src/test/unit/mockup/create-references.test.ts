import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import {
  compileSpec,
  createMockup,
  type JsonObject,
  jsonObjectSchema,
  MAX_CREATE_BODY_BYTES,
  MAX_REFERENCE_BYTES,
  MAX_REFERENCE_FILES,
  mockupNameSchema,
  parseReferences,
  parseSpec,
  safeReferenceName,
} from "../../../mockup";
import { stubPages } from "../../helpers/live-page";
import {
  MOCKUP_API,
  type ServedMockups,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const SPEC = JSON.stringify({
  version: 1,
  title: "Desk",
  pages: [{ id: "home", title: "Home", tree: [] }],
});

const createdSchema = z.object({
  name: z.string(),
  references: z.array(z.string()),
});

const encode = (text: string) => Buffer.from(text).toString("base64");

async function resetMockups({ dir }: ServedMockups): Promise<void> {
  const root = join(dir, "mockups");
  await rm(root, { recursive: true, force: true });
  await mkdir(join(root, "desk"), { recursive: true });
  await writeFile(join(root, "desk", "spec.json"), SPEC);
}

async function foldersOf({ dir }: ServedMockups): Promise<string[]> {
  return (await readdir(join(dir, "mockups"))).sort();
}

async function referencesOf(
  { dir }: ServedMockups,
  name: string,
): Promise<string[]> {
  return (await readdir(join(dir, "mockups", name, "references"))).sort();
}

async function specOf(
  { dir }: ServedMockups,
  name: string,
): Promise<JsonObject> {
  return jsonObjectSchema.parse(
    JSON.parse(await readFile(join(dir, "mockups", name, "spec.json"), "utf8")),
  );
}

describe("[unit] safeReferenceName", () => {
  it("caps a name in bytes too, on a whole character, so the file system takes it and its -2 twin (fails when the cap counts characters, and the create answers 500)", () => {
    const name = `${"設計".repeat(60)}.pdf`;
    const safe = safeReferenceName(name) ?? "";
    const both = parseReferences([
      { name, data: encode("a") },
      { name, data: encode("b") },
    ]);

    expect(Buffer.byteLength(safe)).to.be.within(250, 255);
    expect(safe).to.match(/^(設計)+設?\.pdf$/u);
    expect(safeReferenceName(`${"😀".repeat(90)}.pdf`)).to.match(
      /^(😀)+\.pdf$/u,
    );
    const names = both.ok ? both.files.map((file) => file.name) : [];
    expect(new Set(names).size).to.equal(2);
    for (const saved of names) {
      expect(Buffer.byteLength(saved)).to.be.at.most(255);
    }
  });

  it("keeps only the last path segment, so no name climbs out of the folder (fails an implementation that joins the raw name)", () => {
    expect(safeReferenceName("../x.png")).to.equal("x.png");
    expect(safeReferenceName("a/b.png")).to.equal("b.png");
    expect(safeReferenceName("..\\..\\evil.pdf")).to.equal("evil.pdf");
    expect(safeReferenceName("/etc/passwd.txt")).to.equal("passwd.txt");
  });

  it("drops leading dots, control characters and NUL, and trims (fails an implementation that keeps a hidden or NUL-terminated name)", () => {
    expect(safeReferenceName("..hidden.md")).to.equal("hidden.md");
    expect(safeReferenceName("  a\u0000b.txt ")).to.equal("ab.txt");
    expect(safeReferenceName("a\nb.txt")).to.equal("ab.txt");
  });

  it("refuses a name with no allowed extension, or nothing but dots (fails an implementation that allows `.exe`, `.html`, a bare `..` or a dotfile)", () => {
    for (const name of [
      "a.exe",
      "a.html",
      "a",
      "..",
      ".png",
      "a.png.sh",
      "a/",
    ]) {
      expect(safeReferenceName(name), name).to.equal(undefined);
    }
  });

  it("lowercases the extension but keeps the stem, and caps the length with the extension kept (fails an implementation that cuts the extension off)", () => {
    expect(safeReferenceName("Photo.PNG")).to.equal("Photo.png");
    const capped = safeReferenceName(`${"a".repeat(300)}.pdf`);
    expect(capped).to.have.length(100);
    expect(capped).to.match(/\.pdf$/u);
  });
});

describe("[unit] POST /api/mockup: connection and references", () => {
  const served = serveMockupRoutes(SPEC, undefined, stubPages([]));

  beforeEach(() => resetMockups(served()));

  it("writes the connection as `data` and the spec still validates (fails an implementation that ignores the connection, drops `access` or writes it under another key)", async () => {
    const { owner } = served();

    const answer = await owner.post(MOCKUP_API, {
      title: "CRM",
      connection: { id: "crm", access: "read-write" },
    });

    expect(answer.status).to.equal(200);
    expect((await specOf(served(), "crm")).data).to.deep.equal({
      connection: "crm",
      access: "read-write",
    });
    const read = parseSpec(JSON.stringify(await specOf(served(), "crm")));
    if (!read.ok) throw new Error(JSON.stringify(read.issues));
    expect(
      compileSpec(mockupNameSchema.parse("crm"), read.spec).issues,
    ).to.deep.equal([]);
  });

  it("leaves `data` out when no connection is given (fails an implementation that writes an empty connection)", async () => {
    const { owner } = served();

    await owner.post(MOCKUP_API, { title: "Plain" });

    expect(await specOf(served(), "plain")).to.not.have.property("data");
    expect(await foldersOf(served())).to.deep.equal(["desk", "plain"]);
  });

  it("saves each reference under references/ and answers its path from the folder that holds the mockups (fails an implementation that answers absolute paths or another folder)", async () => {
    const { owner, dir } = served();

    const answer = await owner.post(MOCKUP_API, {
      title: "Refs",
      references: [
        { name: "brief.md", data: encode("# brief") },
        { name: "logo.png", data: encode("png-bytes") },
      ],
    });

    expect(answer.status).to.equal(200);
    expect(createdSchema.parse(answer.data)).to.deep.equal({
      name: "refs",
      references: [
        "mockups/refs/references/brief.md",
        "mockups/refs/references/logo.png",
      ],
    });
    expect(await referencesOf(served(), "refs")).to.deep.equal([
      "brief.md",
      "logo.png",
    ]);
    expect(
      await readFile(
        join(dir, "mockups", "refs", "references", "brief.md"),
        "utf8",
      ),
    ).to.equal("# brief");
  });

  it("sanitises names and dedupes collisions with -2, -3, ignoring case (fails an implementation that overwrites a file of the same name, or compares case-sensitively)", async () => {
    const { owner } = served();

    const answer = await owner.post(MOCKUP_API, {
      title: "Dups",
      references: [
        { name: "a.png", data: encode("1") },
        { name: "A.png", data: encode("2") },
        { name: "sub/a.png", data: encode("3") },
        { name: " ..a.png", data: encode("4") },
      ],
    });

    expect(answer.status).to.equal(200);
    expect(createdSchema.parse(answer.data).references).to.deep.equal([
      "mockups/dups/references/a.png",
      "mockups/dups/references/A-2.png",
      "mockups/dups/references/a-3.png",
      "mockups/dups/references/a-4.png",
    ]);
    expect(await referencesOf(served(), "dups")).to.have.length(4);
  });

  it("cannot be made to write outside references/ by a traversal name (fails an implementation that joins `../x` or `a/b.png` into the path)", async () => {
    const { owner, dir } = served();

    const answer = await owner.post(MOCKUP_API, {
      title: "Escape",
      references: [
        { name: "../x.png", data: encode("1") },
        { name: "a/b.png", data: encode("2") },
        { name: "..\\y.png", data: encode("3") },
        { name: "../../../escape.txt", data: encode("4") },
      ],
    });

    expect(answer.status).to.equal(200);
    expect(await referencesOf(served(), "escape")).to.deep.equal([
      "b.png",
      "escape.txt",
      "x.png",
      "y.png",
    ]);
    expect(await foldersOf(served())).to.deep.equal(["desk", "escape"]);
    expect(await readdir(join(dir, "mockups", "escape"))).to.have.members([
      "references",
      "spec.json",
    ]);
    expect(await readdir(dir)).to.deep.equal(["mockups"]);
  });
});

describe("[unit] POST /api/mockup: refused references", () => {
  const served = serveMockupRoutes(SPEC, undefined, stubPages([]));

  beforeEach(() => resetMockups(served()));

  it("refuses an extension that is not allowed, whole and before anything is written (fails an implementation that skips the allow-list or writes the files before it checks the others)", async () => {
    const { owner } = served();

    const answer = await owner.post(MOCKUP_API, {
      title: "Bad",
      references: [
        { name: "ok.png", data: encode("1") },
        { name: "run.exe", data: encode("2") },
      ],
    });

    expect(answer.status).to.equal(400);
    expect(await foldersOf(served())).to.deep.equal(["desk"]);
  });

  it("takes the whole allow-list (fails an implementation that drops docx, xlsx, svg or csv)", async () => {
    const { owner } = served();
    const names = [
      "a.png",
      "b.jpg",
      "c.jpeg",
      "d.gif",
      "e.webp",
      "f.svg",
      "g.pdf",
      "h.txt",
      "i.md",
      "j.csv",
    ];

    const first = await owner.post(MOCKUP_API, {
      title: "Allowed",
      references: names.map((name) => ({ name, data: encode(name) })),
    });
    const second = await owner.post(MOCKUP_API, {
      title: "Allowed too",
      references: ["k.json", "l.docx", "m.xlsx"].map((name) => ({
        name,
        data: encode(name),
      })),
    });

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);
  });

  it("refuses more than the file limit and one file over the size limit (fails an implementation that checks neither, or checks the encoded size only)", async () => {
    const { owner } = served();
    const one = encode("x");
    const tooMany = Array.from(
      { length: MAX_REFERENCE_FILES + 1 },
      (_, index) => ({
        name: `f${index}.txt`,
        data: one,
      }),
    );
    const big = Buffer.alloc(MAX_REFERENCE_BYTES + 1).toString("base64");

    const answers = await Promise.all(
      [tooMany, [{ name: "big.pdf", data: big }]].map((references) =>
        owner.post(MOCKUP_API, { title: "Limits", references }),
      ),
    );

    expect(answers.map(({ status }) => status)).to.deep.equal([400, 400]);
    expect(await foldersOf(served())).to.deep.equal(["desk"]);
  });

  it("takes one file of exactly the size limit through the HTTP body limit (fails an implementation whose body limit is the 1 MiB default or sized for a smaller file)", async () => {
    const { owner } = served();
    const exact = Buffer.alloc(MAX_REFERENCE_BYTES).toString("base64");

    const answer = await owner.post(MOCKUP_API, {
      title: "Heavy",
      references: [{ name: "a.pdf", data: exact }],
    });

    expect(answer.status).to.equal(200);
    expect(await referencesOf(served(), "heavy")).to.have.length(1);
  });

  it("sizes the body limit for the file limit of files at the size limit each (fails an implementation that derives the limit from a smaller total)", () => {
    const encoded = Math.ceil(MAX_REFERENCE_BYTES / 3) * 4;
    const envelope = JSON.stringify({
      title: "t".repeat(120),
      references: Array.from({ length: MAX_REFERENCE_FILES }, () => ({
        name: `${"n".repeat(96)}.pdf`,
        data: "",
      })),
    }).length;

    expect(MAX_REFERENCE_FILES * encoded + envelope).to.be.at.most(
      MAX_CREATE_BODY_BYTES,
    );
  });

  it("takes ten files of exactly the size limit, with no total over them, and refuses a file one byte over (fails an implementation that keeps a total under ten times the file limit, or a size limit off by one)", () => {
    const exact = Buffer.alloc(MAX_REFERENCE_BYTES).toString("base64");
    const over = Buffer.alloc(MAX_REFERENCE_BYTES + 1).toString("base64");
    const named = (data: string, count: number) =>
      Array.from({ length: count }, (_, index) => ({
        name: `f${index}.pdf`,
        data,
      }));

    expect(parseReferences(named(exact, MAX_REFERENCE_FILES)).ok).to.equal(
      true,
    );
    expect(parseReferences(named(over, 1)).ok).to.equal(false);
  });

  it("refuses base64 that is not base64, whole (fails an implementation that decodes leniently and saves garbage)", async () => {
    const { owner } = served();

    const answers = await Promise.all(
      ["not base64!", "aGk", "aGk=\n", "a=Gk"].map((data) =>
        owner.post(MOCKUP_API, {
          title: "Garbage",
          references: [{ name: "a.txt", data }],
        }),
      ),
    );

    expect(answers.map(({ status }) => status)).to.deep.equal([
      400, 400, 400, 400,
    ]);
    expect(await foldersOf(served())).to.deep.equal(["desk"]);
  });
});

describe("[unit] createMockup: a reference that cannot be written", () => {
  const served = serveMockupRoutes(SPEC, undefined, stubPages([]));

  beforeEach(() => resetMockups(served()));

  it("removes the folder it made when a reference cannot be written (fails an implementation that leaves a half-made mockup behind)", async () => {
    const { dir } = served();
    const root = join(dir, "mockups");

    let failure: unknown;
    try {
      await createMockup(
        root,
        {
          title: "Broken",
          references: [
            { name: "a.txt", bytes: Buffer.from("1") },
            { name: "a.txt", bytes: Buffer.from("2") },
          ],
        },
        stubPages([]),
      );
    } catch (error) {
      failure = error;
    }

    expect(failure).to.be.instanceOf(Error);
    expect(await foldersOf(served())).to.deep.equal(["desk"]);
  });
});

describe("[unit] mockup routes: a mockup that holds references", () => {
  const served = serveMockupRoutes(SPEC, undefined, stubPages([]));

  beforeEach(() => resetMockups(served()));

  it("lists, renames, duplicates and deletes it with its references/ folder along (fails an implementation that trips on the folder, or loses it in a copy)", async () => {
    const { owner } = served();
    await owner.post(MOCKUP_API, {
      title: "Kept",
      references: [{ name: "brief.md", data: encode("hello") }],
    });

    const listed = await owner.get(MOCKUP_API);
    const renamed = await owner.patch(`${MOCKUP_API}/kept`, { name: "moved" });
    const copied = await owner.post(`${MOCKUP_API}/moved/duplicate`, {});

    expect(
      z
        .object({ results: z.array(z.object({ name: z.string() })) })
        .parse(listed.data)
        .results.map(({ name }) => name),
    ).to.include("kept");
    expect(renamed.status).to.equal(200);
    expect(await referencesOf(served(), "moved")).to.deep.equal(["brief.md"]);
    expect(copied.status).to.equal(200);
    expect(await referencesOf(served(), "moved-copy")).to.deep.equal([
      "brief.md",
    ]);
    expect((await owner.delete(`${MOCKUP_API}/moved`)).status).to.equal(200);
    expect(await foldersOf(served())).to.deep.equal(["desk", "moved-copy"]);
  });
});
