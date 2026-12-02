import { computed, ref, shallowRef, watch } from "vue";
import { z } from "zod";
import {
  type DesignAfter,
  type DesignStart,
  choiceOf,
  type ImportAnalysis,
  MAX_IMPORT_CHARACTERS,
  parseImport,
  sourceLength,
  startDocument,
  startId,
} from "../../utils/designImport";
import {
  DESIGN_API,
  type DesignSnapshot,
  parsePreview,
} from "../../utils/designSystem";
import { documentPatch } from "../../utils/designSystemEdits";
import type { DesignSystem } from "./useDesignSystem";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

export interface SourceFile {
  name: string;
  text: string;
}

/** Where the start screen stands: waiting for a source, reading it, showing what it makes, or failed with why. */
type StartStatus = "source" | "reading" | "ready" | "failed";

/** The side of the preview the start screen draws: the design now, or what Apply would write. */
export type StartSide = "before" | "after";

function refusalText(error: {
  code: string;
  message?: string;
  issues?: { pointer: string; message: string }[];
}): string {
  const issue = error.issues?.[0];
  return issue
    ? `${issue.pointer}: ${issue.message}`
    : (error.message ?? error.code);
}

/** What reading a source or a starting point gave: the design it makes, with the import's analysis, or why it could not be read. */
type Reading =
  { after: DesignAfter; analysis?: ImportAnalysis } | { problem: string };

/** The message a refused request carries: the server's when it threw one, else the client's. */
const thrownMessage = z
  .union([
    z
      .object({ data: z.object({ message: z.string() }) })
      .transform((error) => error.data.message),
    z.instanceof(Error).transform((error) => error.message),
  ])
  .catch("the request failed");

function refused(message: string) {
  return { ok: false, error: { code: "refused", message } };
}

async function readImport(
  authFetch: AuthFetch,
  format: string,
  files: readonly SourceFile[],
  mapping: ReadonlyMap<string, string>,
): Promise<Reading> {
  const length = sourceLength(files);
  if (length > MAX_IMPORT_CHARACTERS) {
    return {
      problem: `${length.toLocaleString("en-US")} characters, more than the ${MAX_IMPORT_CHARACTERS.toLocaleString("en-US")} an import reads`,
    };
  }
  const answer = parseImport(
    await authFetch(`${DESIGN_API}/import`, {
      method: "POST",
      body: {
        format,
        files,
        mapping: [...mapping].map(([row, choice]) => ({ row, choice })),
      },
    }).catch((error: unknown) => refused(thrownMessage.parse(error))),
  );
  if (!answer) return { problem: "unexpected answer" };
  if (!answer.ok) return { problem: refusalText(answer.error) };
  const { document, compiled } = answer.data;
  return {
    analysis: answer.data,
    after: {
      document,
      values: {
        ...compiled.values,
        increasedContrast: compiled.increasedContrast,
      },
      colors: compiled.colors,
    },
  };
}

async function readStart(
  authFetch: AuthFetch,
  kind: "dms-default" | "blank",
  now: DesignSnapshot | undefined,
): Promise<Reading> {
  const current = now?.document;
  if (!current) return { problem: "the design system cannot be edited here" };
  const document = startDocument(kind, current);
  const answer = parsePreview(
    await authFetch(`${DESIGN_API}/preview`, {
      method: "POST",
      body: documentPatch(current, document),
    }).catch((error: unknown) => refused(thrownMessage.parse(error))),
  );
  if (!answer) return { problem: "unexpected answer" };
  if (!answer.ok) return { problem: refusalText(answer.error) };
  const { values, increasedContrast, colors = {} } = answer.data;
  return {
    after: { document, values: { ...values, increasedContrast }, colors },
  };
}

/**
 * The start screen of the Design system: a starting point or an import,
 * read on the dev server into the design it makes, nothing written. An
 * import is shown with the place of each of its values; each place the
 * person changes is sent back with the source, which the server reads again.
 * While the screen shows the after side, the design draws it everywhere,
 * page previews included; Apply writes it as one entry of the design
 * history, and closing the screen draws the design as it is.
 */
export function useDesignStart(design: DesignSystem, authFetch: AuthFetch) {
  const start = shallowRef<DesignStart>();
  const files = shallowRef<readonly SourceFile[]>([]);
  const mapping = shallowRef<ReadonlyMap<string, string>>(new Map());
  const analysis = shallowRef<ImportAnalysis>();
  const proposed = shallowRef<ReadonlyMap<string, string>>(new Map());
  const isOpen = ref(false);
  const after = shallowRef<DesignAfter>();
  const status = ref<StartStatus>("source");
  const problem = ref<string>();
  const side = ref<StartSide>("after");
  let asked = 0;

  async function read(): Promise<void> {
    const shown = start.value;
    if (!shown) return;
    asked += 1;
    const id = asked;
    status.value = "reading";
    problem.value = undefined;
    const reading =
      shown.kind === "import"
        ? await readImport(authFetch, shown.format, files.value, mapping.value)
        : await readStart(authFetch, shown.kind, design.snapshot.value);
    if (id !== asked) return;
    if ("problem" in reading) {
      status.value = "failed";
      problem.value = reading.problem;
      return;
    }
    analysis.value = reading.analysis;
    if (reading.analysis && mapping.value.size === 0) {
      const { rows, roles } = reading.analysis.proposal;
      proposed.value = new Map(
        rows.map((row) => [row.id, choiceOf(row, roles)]),
      );
    }
    after.value = reading.after;
    status.value = "ready";
  }

  function reset(): void {
    asked += 1;
    files.value = [];
    mapping.value = new Map();
    analysis.value = undefined;
    proposed.value = new Map();
    after.value = undefined;
    status.value = "source";
    problem.value = undefined;
    side.value = "after";
  }

  watch([start, side, after], () => {
    design.showDraft(
      start.value && side.value === "after" ? after.value?.values : undefined,
    );
  });

  return {
    start,
    files,
    mapping,
    analysis,
    after,
    status,
    problem,
    side,
    proposed,
    isOpen: computed({
      get: () => isOpen.value,
      set: (open: boolean) => {
        if (open) return;
        isOpen.value = false;
        reset();
        start.value = undefined;
      },
    }),
    /** Opens the screen on `chosen`: a starting point is read at once, an import once its source is given. */
    open: (chosen: DesignStart) => {
      reset();
      start.value = chosen;
      isOpen.value = true;
      if (chosen.kind !== "import") read().catch(() => undefined);
    },
    /** Reads `given` as the import's source, the places chosen before forgotten. */
    setSource: (given: readonly SourceFile[]) => {
      files.value = given;
      mapping.value = new Map();
      if (given.length > 0) read().catch(() => undefined);
    },
    /** Places `row` on `choice`, or back where the import proposed it. */
    place: (row: string, choice: string, proposed: string) => {
      const next = new Map(mapping.value);
      if (choice === proposed) next.delete(row);
      else next.set(row, choice);
      mapping.value = next;
      read().catch(() => undefined);
    },
    /** Closes the screen and writes what it shows as one entry of the design history, drawn until it is written. */
    apply: async () => {
      const chosen = start.value;
      const document = after.value?.document;
      if (!chosen || !document) return;
      isOpen.value = false;
      await design.replace(startId(chosen), document);
      reset();
      start.value = undefined;
    },
  };
}

export type DesignStartFlow = ReturnType<typeof useDesignStart>;
