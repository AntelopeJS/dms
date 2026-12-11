import fs from "node:fs";
import path from "node:path";
import { HOSTED_FONTS } from "@antelopejs/dms-design";
import { assetFiles } from "./design-system-files";
import { readDesignFiles } from "./design-layout";
import {
  designSystemDirectory,
  platformDesignSystem,
  resolveDesignSystem,
} from "./design-systems";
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
 * What the pages of `mockup` are drawn with of the design system: the
 * platform system's folder, which the dashboard is built from, and the folder
 * of the system the mockup uses when it is another. Their logo and font
 * files are read with them, and so are the fonts the builder hosts. A capture of a page
 * drawn with another fingerprint shows another design. Reading it writes
 * nothing.
 */
export function designFingerprint(mockup?: string): string {
  const platform = designSystemDirectory(platformDesignSystem());
  const read = mockup === undefined ? undefined : resolveDesignSystem(mockup);
  return contentVersion(
    JSON.stringify([
      directoryPrint(platform),
      read !== undefined && read.directory !== platform
        ? directoryPrint(read.directory)
        : null,
      HOSTED_FONTS.map(
        ({ packageName, version }) => `${packageName}@${version}`,
      ),
    ]),
  );
}
