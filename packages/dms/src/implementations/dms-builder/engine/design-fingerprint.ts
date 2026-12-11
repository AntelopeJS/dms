import fs from "node:fs";
import path from "node:path";
import { HOSTED_FONTS } from "@antelopejs/dms-design";
import { draftDirectory } from "./design-draft-files";
import { assetFiles } from "./design-system-files";
import { designDirectory, readDesignFiles } from "./design-layout";
import { contentVersion } from "./page-structure";

/** The version of the design files in `directory`, with the name and size of each logo and font file beside them. */
function directoryPrint(directory: string) {
  return {
    version: readDesignFiles(directory).version,
    assets: assetFiles(directory).map((file) => [
      file,
      fs.statSync(path.join(directory, file)).size,
    ]),
  };
}

/**
 * What the pages of `mockup` are drawn with of the design system: `design/`,
 * the mockup's draft while it holds one, their logo and font files, and the
 * fonts the builder hosts. A capture of a page drawn with another fingerprint
 * shows another design. Reading it writes nothing.
 */
export function designFingerprint(mockup?: string): string {
  const draft = mockup === undefined ? undefined : draftDirectory(mockup);
  return contentVersion(
    JSON.stringify([
      directoryPrint(designDirectory()),
      draft !== undefined && fs.existsSync(draft)
        ? directoryPrint(draft)
        : null,
      HOSTED_FONTS.map(
        ({ packageName, version }) => `${packageName}@${version}`,
      ),
    ]),
  );
}
