import { z } from "zod";
import type { DesignDocument } from "../../layers/dms-ui/app/entries/utils/designSystem";
import { DESIGN_API } from "../../layers/dms-ui/app/entries/utils/designSystem";
import {
  type FakeDesign,
  fakeDesign,
  fakeComponentsCss,
  fakeValues,
  merged,
  rolesOf,
  snapshotAnswer,
  writeBody,
} from "./mockup-design-backend";

/** A value both the draft and `design/` changed, as the fake answers it. */
interface FakeOverlap {
  pointer: string;
  base: string;
  project: string;
  draft: string;
}

/** The fake design routes with a mockup's draft: a write naming the mockup goes to the draft while the edits are drafts or a draft stands, else to `design/`, as the server decides; apply, discard and restore move the draft. */
export interface FakeDraftDesign extends FakeDesign {
  edits: "draft" | "direct";
  draft: DesignDocument | undefined;
  draftVersion: number;
  overlaps: FakeOverlap[];
  /** The values the draft changes, as the engine names them; the primary role unless a test sets others. */
  changes: string[];
  /** Each request, as `METHOD url`. */
  calls: string[];
  /** Where each write landed, oldest first. */
  wrote: Array<"draft" | "design">;
  /** The `keep` the last apply sent. */
  kept: Record<string, string> | undefined;
}

/** The request a fake route answers. */
type FakeInit = Parameters<FakeDesign["answer"]>[1];

const applyBody = z.object({
  keep: z.record(z.string(), z.string()).optional(),
});
const editsBody = z.object({ edits: z.enum(["draft", "direct"]) });

/** Where the fake project's `design/` is, which names the project. */
export const FAKE_PROJECT_DESIGN = "/projects/shop/design";

function draftAnswer(design: FakeDraftDesign) {
  const answer = snapshotAnswer(design);
  const project = {
    ...answer,
    data: { ...answer.data, projectDirectory: FAKE_PROJECT_DESIGN },
  };
  const draft = design.draft;
  if (draft === undefined) {
    return {
      ...project,
      data: {
        ...project.data,
        design: {
          ...project.data.design,
          edits: design.edits,
          draft: { exists: false, changes: [], overlaps: [] },
        },
      },
    };
  }
  const { system: _read, ...held } = project.data;
  return {
    ok: true,
    data: {
      ...held,
      design: {
        ...project.data.design,
        version: `d${design.draftVersion}`,
        document: draft,
        compiled: {
          colors: Object.fromEntries(rolesOf(draft)),
          values: fakeValues(draft),
          increasedContrast: fakeValues(draft),
        },
        edits: design.edits,
        draft: {
          exists: true,
          changes: design.changes,
          overlaps: design.overlaps,
        },
      },
      componentsCss: fakeComponentsCss(draft),
      project: {
        values: fakeValues(design.document),
        increasedContrast: fakeValues(design.document),
        document: design.document,
      },
    },
  };
}

function refused(detail: string) {
  return { ok: false, error: { code: "unsupported", detail } };
}

interface Moved {
  discarded?: DesignDocument;
  applied?: { document: DesignDocument; draft: DesignDocument };
}

function setEdits(design: FakeDraftDesign, init: FakeInit) {
  const { edits } = editsBody.parse(init?.body);
  if (edits === "direct" && design.draft) {
    return refused("apply or discard the design drafts of demo");
  }
  design.edits = edits;
  return { ok: true, data: edits };
}

function apply(design: FakeDraftDesign, draft: DesignDocument, init: FakeInit) {
  const { keep } = applyBody.parse(init?.body ?? {});
  design.kept = keep;
  if (design.overlaps.some(({ pointer }) => keep?.[pointer] === undefined))
    return refused("choose project or draft");
  const applied = { document: design.document, draft };
  design.document = draft;
  design.draft = undefined;
  design.version += 1;
  return applied;
}

function restore(design: FakeDraftDesign, moved: Moved): void {
  if (moved.applied) {
    design.document = moved.applied.document;
    design.draft = moved.applied.draft;
    design.version += 1;
  } else if (moved.discarded) {
    design.draft = moved.discarded;
  }
  moved.applied = undefined;
  moved.discarded = undefined;
}

/** What the routes that move the draft as a whole answer, or undefined for another route. */
function draftRoute(
  design: FakeDraftDesign,
  moved: Moved,
  url: string,
  init: FakeInit,
) {
  const draft = design.draft;
  if (url === `${DESIGN_API}/edits`) return setEdits(design, init);
  if (url === `${DESIGN_API}/draft/apply` && draft) {
    const applied = apply(design, draft, init);
    if ("ok" in applied) return applied;
    moved.applied = applied;
    return { ok: true, data: {} };
  }
  if (url === `${DESIGN_API}/draft/discard` && draft) {
    moved.discarded = draft;
    design.draft = undefined;
    return { ok: true, data: {} };
  }
  if (url === `${DESIGN_API}/draft/restore`) {
    restore(design, moved);
    return { ok: true, data: {} };
  }
  return undefined;
}

/** A fake of the design routes where the project's edits are drafts, with mockup `demo`'s draft. */
export function fakeDraftDesign(): FakeDraftDesign {
  const base = fakeDesign();
  const project = base.answer;
  const moved: Moved = {};
  const design: FakeDraftDesign = Object.assign(base, {
    edits: "draft" as const,
    draft: undefined,
    draftVersion: 1,
    overlaps: [],
    changes: ["/theme/roles/primary"],
    calls: [],
    wrote: [],
    kept: undefined,
  });
  design.answer = (requested, init) => {
    const method = init?.method ?? "GET";
    design.calls.push(`${method} ${requested}`);
    const [url = "", query = ""] = requested.split("?");
    const routed = draftRoute(design, moved, url, init);
    if (routed !== undefined) return routed;
    const isNamed = new URLSearchParams(query).has("mockup");
    if (!isNamed || url !== DESIGN_API) return project(requested, init);
    if (method !== "PATCH") return draftAnswer(design);
    const isDraft = design.edits === "draft" || design.draft !== undefined;
    design.wrote.push(isDraft ? "draft" : "design");
    if (!isDraft) return project(requested, init);
    const body = writeBody.parse(init?.body ?? {});
    design.writes.push(body);
    design.draft = merged(design.draft ?? design.document, body);
    design.draftVersion += 1;
    return { ok: true, data: { version: `d${design.draftVersion}` } };
  };
  return design;
}
