import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const INTERFACE_BASE = join(ROOT, "../../interface-dms/src/base");
const LAYER_APP = join(ROOT, "layers/dms-ui/app");
const PACKAGE_DOC = " * @packageDocumentation";

/**
 * Each file of interface-dms's `base/` the layer keeps a copy of, the layer
 * never importing the package. `replace` lists the `[from, to]` texts of the
 * source that the layer reads another way, each found once.
 *
 * @type {{ source: string, copy: string, replace: [string, string][] }[]}
 */
const COPIES = [
  {
    source: "composition-atoms.ts",
    copy: "build/composition/compositionAtoms.generated.ts",
    replace: [],
  },
  {
    source: "block-save.ts",
    copy: "types/block-save.generated.ts",
    replace: [
      [
        'from "./types/composed-text"',
        'from "#dms-core/app/types/composed-text"',
      ],
    ],
  },
  {
    source: "calendar-resources.ts",
    copy: "types/calendar-resources.generated.ts",
    replace: [
      [
        'from "./types/composed-text"',
        'from "#dms-core/app/types/composed-text"',
      ],
    ],
  },
  {
    source: "calendar-form.ts",
    copy: "types/calendar-form.generated.ts",
    replace: [
      ['from "./calendar-types"', 'from "./calendar.generated"'],
      [
        'from "./types/composed-text"',
        'from "#dms-core/app/types/composed-text"',
      ],
    ],
  },
  {
    source: "calendar-types.ts",
    copy: "types/calendar.generated.ts",
    replace: [
      ['from "./block-save"', 'from "./block-save.generated"'],
      ['from "./form-types"', 'from "../composables/form/types/field"'],
      ['} from "./calendar-form";', '} from "./calendar-form.generated";'],
      [
        'export * from "./calendar-form";',
        'export * from "./calendar-form.generated";',
      ],
      [
        '} from "./calendar-resources";',
        '} from "./calendar-resources.generated";',
      ],
      [
        'export * from "./calendar-resources";',
        'export * from "./calendar-resources.generated";',
      ],
      [
        'import type { ActionTargetSerialized } from "./types/action-target";',
        'import type { ActionTarget as ActionTargetSerialized } from "../composables/table-view/types/action-target";',
      ],
      [
        'from "./types/composed-text"',
        'from "#dms-core/app/types/composed-text"',
      ],
      ['from "./types/json"', 'from "#dms-core/app/types/json"'],
      ['from "./types/tone"', 'from "#dms-core/app/types/tone"'],
    ],
  },
  {
    source: "calendar-save.ts",
    copy: "types/calendar-save.generated.ts",
    replace: [
      ['from "./block-save"', 'from "./block-save.generated"'],
      ['from "./calendar-types"', 'from "./calendar.generated"'],
    ],
  },
  {
    source: "matrix-types.ts",
    copy: "types/matrix.generated.ts",
    replace: [
      ['from "./block-save"', 'from "./block-save.generated"'],
      ['from "./types/json"', 'from "#dms-core/app/types/json"'],
    ],
  },
];

/**
 * @param {string} text
 * @param {string} from
 * @param {string} to
 * @param {string} source
 * @returns {string} `text` with `from` written as `to`.
 * @throws When `from` is not found exactly once.
 */
function replaceOnce(text, from, to, source) {
  const found = text.split(from).length - 1;
  if (found !== 1)
    throw new Error(`${source} holds ${found} matches of ${from}, expected 1`);
  return text.replace(from, () => to);
}

/**
 * @param {{ source: string, replace: [string, string][] }} entry
 * @returns {string} The text the layer's copy of `entry.source` must hold.
 */
function expected({ source, replace }) {
  const header = [
    ` * Copied from interface-dms's \`base/${source}\` by \`pnpm interface-copies\`: edit that file.`,
    " *",
    PACKAGE_DOC,
  ].join("\n");
  const sourceText = readFileSync(join(INTERFACE_BASE, source), "utf8");
  return replace.reduce(
    (text, [from, to]) => replaceOnce(text, from, to, source),
    replaceOnce(sourceText, PACKAGE_DOC, header, source),
  );
}

/** Throws when a layer copy differs from the interface-dms file it copies. */
export function assertInterfaceCopies() {
  for (const entry of COPIES) {
    const copy = join(LAYER_APP, entry.copy);
    if (!existsSync(copy) || readFileSync(copy, "utf8") !== expected(entry))
      throw new Error(
        `${relative(ROOT, copy)} is out of date: run pnpm interface-copies`,
      );
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const entry of COPIES)
    writeFileSync(join(LAYER_APP, entry.copy), expected(entry));
}
