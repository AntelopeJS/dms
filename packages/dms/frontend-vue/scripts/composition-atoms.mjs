import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = join(ROOT, "../../interface-dms/src/base/composition-atoms.ts");
const COPY = join(
  ROOT,
  "layers/dms-ui/app/build/composition/compositionAtoms.generated.ts",
);
const PACKAGE_DOC = " * @packageDocumentation";
const COPIED = [
  " * Copied from interface-dms's `base/composition-atoms.ts` by `pnpm composition-atoms`: edit that file.",
  " *",
  PACKAGE_DOC,
].join("\n");

/** @returns {string} The text the layer's copy of the composition contract must hold. */
function expected() {
  return readFileSync(SOURCE, "utf8").replace(PACKAGE_DOC, COPIED);
}

/** Throws when the layer's copy differs from interface-dms's composition contract. */
export function assertCompositionAtomsCopied() {
  if (!existsSync(COPY) || readFileSync(COPY, "utf8") !== expected())
    throw new Error(
      `${relative(ROOT, COPY)} is out of date: run pnpm composition-atoms`,
    );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(COPY, expected());
}
