import fs from "node:fs";
import path from "node:path";
import { HOSTED_FONTS } from "@antelopejs/dms-design";
import { designSystemOfMockup, draftDirectory } from "./design-draft-files";
import { assetFiles } from "./design-system-files";
import { readDesignFiles } from "./design-layout";
import { designSystemDirectory, platformDesignSystem } from "./design-systems";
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

/** The folder `mockup` reads of the design: its draft while it holds one, else the folder of its design system; undefined when no mockup has the name. */
function readFolder(mockup: string): string | undefined {
  const draft = draftDirectory(mockup);
  if (fs.existsSync(draft)) return draft;
  const system = designSystemOfMockup(mockup);
  return system === undefined ? undefined : designSystemDirectory(system);
}

/**
 * What the pages of `mockup` are drawn with of the design system: the
 * platform system's folder, which the dashboard is built from, and the folder
 * the mockup reads when it is another. Their logo and font files are read
 * with them, and so are the fonts the builder hosts. A capture of a page
 * drawn with another fingerprint shows another design. Reading it writes
 * nothing.
 */
export function designFingerprint(mockup?: string): string {
  const platform = designSystemDirectory(platformDesignSystem());
  const read = mockup === undefined ? undefined : readFolder(mockup);
  return contentVersion(
    JSON.stringify([
      directoryPrint(platform),
      read !== undefined && read !== platform ? directoryPrint(read) : null,
      HOSTED_FONTS.map(
        ({ packageName, version }) => `${packageName}@${version}`,
      ),
    ]),
  );
}
