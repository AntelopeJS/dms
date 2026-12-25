import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { expect } from "chai";

describe("[unit] FileType and ImageType with several files", () => {
  it("take at most 100 files, or the max their type gives, before any file is looked up (fails when a list of any length is read file by file)", async () => {
    const { FileType, ImageType } = DefaultDataTypes;
    const file = "";
    const image = { key: "" };
    const cases = [
      { type: new FileType({ multiple: true }), item: file, max: 100 },
      { type: new FileType({ multiple: true, max: 2 }), item: file, max: 2 },
      {
        type: new FileType({ multiple: true, max: 101 }),
        item: file,
        max: 101,
      },
      { type: new ImageType({ multiple: true }), item: image, max: 100 },
      {
        type: new ImageType({ multiple: true, max: 2 }),
        item: image,
        max: 2,
      },
    ];
    for (const { type, item, max } of cases) {
      const accepts = async (length: number) =>
        (
          await type
            .getValidation()
            .safeParseAsync(Array.from({ length }, () => item))
        ).success;
      expect(await accepts(max), `${max} of ${max}`).to.equal(true);
      expect(await accepts(max + 1), `${max + 1} of ${max}`).to.equal(false);
    }
  });
});
