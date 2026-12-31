import { execFileSync } from "node:child_process";
import { chmod, mkdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";
import { itOnPosix } from "../../helpers/posix";

const BANNER = "loyalty-banner";
const ANSWER_MS = 5000;
const DEFINITION_LIMIT = 1024 * 1024;
const SPEC_LIMIT = 16 * 1024 * 1024;

const compositionsSchema = z.object({
  compositions: z.array(
    z.object({
      name: z.string(),
      invalid: z.string().optional(),
      pending: z.literal(true).optional(),
      usedIn: z.array(z.object({ mockup: z.string(), places: z.number() })),
    }),
  ),
});
const mockupsSchema = z.object({
  results: z.array(z.object({ name: z.string() })),
});

/** A file a project can hold at `path` that is no plain readable file of the expected size; `limit` is the side's size cap; `test` is `itOnPosix` for a file only POSIX can make. */
const INPUTS: {
  title: string;
  make: (path: string, limit: number) => Promise<void>;
  test?: typeof itOnPosix;
}[] = [
  {
    title: "a file the server may not read (EACCES)",
    test: itOnPosix,
    make: async (path) => {
      await writeFile(path, "{}");
      await chmod(path, 0o000);
    },
  },
  {
    title: "a link to itself (ELOOP)",
    make: (path) => symlink(path, path),
  },
  {
    title: "a named pipe, which would block an open (FIFO)",
    test: itOnPosix,
    make: async (path) => {
      execFileSync("mkfifo", [path]);
    },
  },
  {
    title: "a link to nothing",
    make: (path) => symlink(`${path}.gone`, path),
  },
  {
    title: "a directory",
    make: (path) => mkdir(path),
  },
  {
    title: "bytes that are no UTF-8",
    make: (path) => writeFile(path, Buffer.from([0xff, 0xfe, 0x7b, 0x80])),
  },
  {
    title: "a file past the size cap",
    make: (path, limit) => writeFile(path, Buffer.alloc(limit + 1, 0x20)),
  },
];

describe("[unit] the project's compositions and mockups beside a file that is no plain readable file", () => {
  const served = serveMockupRoutes(
    JSON.stringify({ version: 1, title: "Desk", pages: [] }),
  );
  let owner: AxiosInstance;
  let root: string;
  const components = () => join(root, "design", "components");
  const mockups = () => join(root, "mockups");

  before(async () => {
    ({ owner, dir: root } = served());
    await mkdir(components(), { recursive: true });
    await writeFile(
      join(components(), `${BANNER}.json`),
      JSON.stringify({ tree: { component: "DmsCardPanel" } }),
    );
    await mkdir(join(mockups(), "crm"), { recursive: true });
    await writeFile(
      join(mockups(), "crm", "spec.json"),
      JSON.stringify({
        version: 1,
        title: "Crm",
        pages: [
          {
            id: "accounts",
            title: "Accounts",
            tree: [{ type: "Composition", options: { uses: BANNER } }],
          },
        ],
      }),
    );
  });

  async function listed() {
    const { data }: { data: unknown } = await owner.get(
      `${MOCKUP_API}-components`,
      { timeout: ANSWER_MS },
    );
    return compositionsSchema.parse(data).compositions;
  }

  async function mockupNames(): Promise<string[]> {
    const { data }: { data: unknown } = await owner.get(MOCKUP_API, {
      timeout: ANSWER_MS,
    });
    return mockupsSchema.parse(data).results.map(({ name }) => name);
  }

  async function cleared(path: string): Promise<void> {
    await chmod(path, 0o644).catch(() => undefined);
    await rm(path, { recursive: true, force: true });
  }

  for (const input of INPUTS) {
    const test = input.test ?? it;
    test(`lists ${input.title} in design/components as broken, beside the good composition (fails when it answers 500 or hangs)`, async () => {
      const path = join(components(), "zz-odd.json");
      await input.make(path, DEFINITION_LIMIT);
      try {
        const compositions = await listed();
        expect(
          compositions.find(({ name }) => name === BANNER)?.invalid,
        ).to.equal(undefined);
        expect(compositions.find(({ name }) => name === "zz-odd")?.invalid)
          .to.be.a("string")
          .and.not.equal("");
      } finally {
        await cleared(path);
      }
    });

    test(`counts no use in ${input.title} as a mockup's spec and keeps both lists, that mockup listed too (fails when it answers 500, hangs or leaves the mockup out)`, async () => {
      const path = join(mockups(), "zz-odd", "spec.json");
      await mkdir(dirname(path), { recursive: true });
      await input.make(path, SPEC_LIMIT);
      try {
        expect(
          (await listed()).find(({ name }) => name === BANNER)?.usedIn,
        ).to.deep.equal([{ mockup: "crm", places: 1 }]);
        expect(await mockupNames()).to.include.members([
          "crm",
          "desk",
          "zz-odd",
        ]);
      } finally {
        await cleared(path);
        await rm(dirname(path), { recursive: true, force: true });
      }
    });
  }

  it("answers no defined composition when design/components is a plain file, the name a mockup uses staying listed as pending (fails when it answers 500 or lists a file that cannot be read as defined)", async () => {
    await rename(components(), `${components()}.kept`);
    await writeFile(components(), "not a folder");
    try {
      expect(await listed()).to.deep.equal([
        {
          name: BANNER,
          pending: true,
          usedIn: [{ mockup: "crm", places: 1 }],
        },
      ]);
    } finally {
      await rm(components());
      await rename(`${components()}.kept`, components());
    }
  });

  it("answers no mockup and no use when mockups is a plain file (fails when it answers 500)", async () => {
    await rename(mockups(), `${mockups()}.kept`);
    await writeFile(mockups(), "not a folder");
    try {
      expect(
        (await listed()).find(({ name }) => name === BANNER)?.usedIn,
      ).to.deep.equal([]);
      expect(await mockupNames()).to.deep.equal([]);
    } finally {
      await rm(mockups());
      await rename(`${mockups()}.kept`, mockups());
    }
  });
});
