// @vitest-environment jsdom
import { expect, it } from "vitest";
import {
  addReferences,
  readReference,
} from "../layers/dms-ui/app/entries/mockups/references";

const MIB = 1024 * 1024;

/** A file of the given name that reports `size` bytes, without allocating them. */
function fileOf(name: string, size = 1): File {
  const file = new File([], name);
  Object.defineProperty(file, "size", { value: size });
  return file;
}

it("takes the extensions the create API stores, in any case, and refuses the others by name (fails on an allow list that drops docx or xlsx, is case-sensitive, or lets an executable or a file with no extension through)", () => {
  const stored = [
    "png",
    "jpg",
    "jpeg",
    "gif",
    "webp",
    "svg",
    "pdf",
    "txt",
    "md",
    "csv",
    "json",
    "docx",
    "xlsx",
  ].map((extension) => fileOf(`file.${extension.toUpperCase()}`));
  const refused = [fileOf("run.exe"), fileOf("README"), fileOf("a.png.zip")];

  expect(stored.flatMap((file) => addReferences([], [file]).problems)).toEqual(
    [],
  );
  expect(addReferences([], refused)).toEqual({
    files: [],
    problems: [
      { kind: "type", name: "run.exe" },
      { kind: "type", name: "README" },
      { kind: "type", name: "a.png.zip" },
    ],
  });
});

it("takes a file of exactly 25 MiB and refuses one byte more (fails on a limit off by one, one counted in a thousand bytes, or the old 5 MiB limit)", () => {
  const exact = fileOf("exact.png", 25 * MIB);
  const over = fileOf("over.png", 25 * MIB + 1);

  expect(addReferences([], [exact]).files).toEqual([exact]);
  expect(addReferences([], [over])).toEqual({
    files: [],
    problems: [{ kind: "size", name: "over.png" }],
  });
});

it("takes ten files and refuses the eleventh, counting the files already held (fails on a limit that counts only the files of one pick, or one off by one)", () => {
  const held = Array.from({ length: 9 }, (_, index) =>
    fileOf(`held-${index}.png`),
  );
  const tenth = fileOf("tenth.png");
  const eleventh = fileOf("eleventh.png");

  const checked = addReferences(held, [tenth, eleventh]);

  expect(checked.files).toEqual([...held, tenth]);
  expect(checked.problems).toEqual([{ kind: "count", name: "eleventh.png" }]);
});

it("takes ten files of 25 MiB with no total over them (fails on a total cap kept under ten times the file limit)", () => {
  const files = Array.from({ length: 10 }, (_, index) =>
    fileOf(`big-${index}.pdf`, 25 * MIB),
  );

  expect(addReferences([], files)).toEqual({ files, problems: [] });
});

it("reads a file as base64 with no data: prefix, under its own name (fails on a data URL sent as the content, or a name that is lost)", async () => {
  const reference = await readReference(new File(["hello"], "note.txt"));

  expect(reference).toEqual({ name: "note.txt", data: btoa("hello") });
});

it("reads an empty file as an empty content (fails on a prefix left in the data of a file with nothing in it)", async () => {
  const reference = await readReference(new File([], "empty.txt"));

  expect(reference).toEqual({ name: "empty.txt", data: "" });
});
